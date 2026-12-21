// Exercise the same draft, edit and save path as the studio. Model replies are
// recorded or fixed. No network calls, solver, balance threshold or player verdict.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import R from '@dimforge/rapier3d-compat';
import { firstGeneration } from '../src/act/first.js';
import { checkDraft, remakeAndKeep } from '../src/act/remake.js';
import { readEdits, undoLast } from '../src/act/edit.js';
import { createWork, workFile, parseWork } from '../platform/src/works.js';
import { digest } from './review-receipt.mjs';

const read = (file) => JSON.parse(fs.readFileSync(new URL('../docs/' + file, import.meta.url), 'utf8'));
const memory = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
};

// The last three changes have independent, exact expected effects. Do not
// compute the expected game using the editor being tested.
function followUps(camp) {
  return camp.pets
    ? [['pets', 'cost', 32, '把培养费用改成 32 金'], ['pets', 'sight', 14, '观察距离改为 14 米'], ['pets', 'gift', 16, '入队奖励改为 16 金']]
    : [['waves', 'gold', 52, '防守奖励改为 52 金'], ['harder', 'hp', 0.24, '每夜敌人生命增加 24%'], ['harder', 'carry', 0.6, '每夜结转六成余钱']];
}

export async function replayFactory(sample) {
  const { wish, answer, edits, sha256, checks, scenario } = sample;
  const start = performance.now();
  // Recordings made before presentation presets had no defaults to merge.
  // Keep comparing complete versions, including any explicitly selected parts.
  const first = await firstGeneration(R, wish, { expected: checks, answer: () => structuredClone(answer), rounds: 0,
    presentationDefaults: sample.presentationDefaults ?? null });
  assert.ifError(first.why);
  const startupMs = Math.round(performance.now() - start);
  assert.equal(first.checks, 'basic');
  assert.equal(digest(first.game), sha256[0], scenario + ' 首版与原作品不符');
  const { name, title, plays } = first.game.camp;
  const store = memory();
  const created = createWork(store, name, title, first.game, { brief: wish, firstReport: { expected: checks } });
  assert.ifError(created.why);
  const as = created.work.id;
  const history = [sha256[0]];
  const steps = [];
  async function change(text, changes, expected) {
    const before = readEdits(store, as);
    const result = await remakeAndKeep(R, store, name, before.game, before.history, text, {
      as, before, rounds: 0, answer: () => ({ changes: structuredClone(changes) }),
    });
    assert.ifError(result.why);
    assert.equal(result.checks, 'basic');
    const saved = readEdits(store, as);
    assert.equal(saved.history.length, history.length);
    assert.deepEqual(saved.firstReport.expected, checks);
    assert.equal(digest(saved.game), expected, title + ' 第 ' + history.length + ' 次追改偏离预期');
    assert.notEqual(history.at(-1), expected, '改动没有生效');
    history.push(expected);
    steps.push(text);
  }
  for (const [i, e] of edits.entries()) await change(e.wish, e.changes, sha256[i + 1]);
  for (const [of, k, v, text] of followUps(first.game.camp)) {
    const next = readEdits(store, as).game;
    next.camp[of][k] = v;
    await change(text, [{ op: 'set', of, k, id: name, v }], digest(next));
  }

  const final = readEdits(store, as);
  const file = workFile({ id: name, name: title }, final.game);
  assert.ifError(file.why);
  const copy = parseWork(file.body);
  assert.ifError(copy.why);
  assert.deepEqual(checkDraft(R, name, copy.game), []);
  const imported = createWork(store, copy.base, copy.name, copy.game, { imported: true });
  assert.ifError(imported.why);
  assert.notEqual(imported.work.id, as);
  for (let i = steps.length - 1; i >= 0; i--) {
    assert.equal(undoLast(store, as).text, steps[i]);
    assert.equal(digest(readEdits(store, as).game), history[i]);
  }
  assert.equal(digest(readEdits(store, imported.work.id).game), history.at(-1));
  return { scenario, title, plays, startupMs, recorded: edits.length, controlled: steps.length - edits.length,
    unresolved: first.experience.items.filter((i) => i.expected && i.status !== 'observed').map((i) => [i.name, i.status]),
    reopened: true, restored: true };
}

export async function checkFactory() {
  await R.init();
  const rows = [];
  for (const id of read('plan.json').qualification.samples) {
    if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error('无效的样本编号');
    rows.push(await replayFactory(read('data/acceptance/' + id + '.json')));
  }
  const combinations = new Set(rows.map((r) => [...r.plays].sort().join('+')));
  assert.ok(combinations.size >= 2, '跨作品对照缺少不同玩法组合');
  return { mode: 'offline', combinations: combinations.size, rows };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await checkFactory();
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else {
    console.log('离线回归 · ' + report.combinations + ' 种玩法组合。用时只含本地构建和输入，不含模型、加载或人工时间。');
    const labels = { unknown: '待实测', gap: '有缺口', risk: '有风险' };
    for (const r of report.rows) {
      console.log(r.title + ' · ' + r.startupMs + ' ms · 追改 ' + r.recorded + ' 次旧回复 + ' + r.controlled + ' 次指定改动 · 导入和逐版撤销通过');
      console.log('  首版缺口或待验项 ' + (r.unresolved.map(([name, status]) => name + ' ' + labels[status]).join('、') || '无记录'));
    }
    console.log('与旧稿一致不代表符合愿望。真实生成与本人结论见 node scripts/plan.mjs --review。');
  }
}
