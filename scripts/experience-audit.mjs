// Offline qualification of a real work. The usual first draft does not run
// these extra strategies. Run with --help for the bounded counterfactuals.
import fs from 'node:fs';
import path from 'node:path';
import { digest, runtimeId, receipt } from './review-receipt.mjs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import R from '@dimforge/rapier3d-compat';
import { parseWork } from '../platform/src/works.js';
import { apply } from '../src/act/remake.js';
import { firstMap } from '../src/act/first-layout.js';
import { PLAYS, experiencesFor } from '../src/act/plays.js';
import { playSwitches, withParts } from '../src/act/parts.js';
import { reviewExperience } from '../src/act/experience.js';
import { meet, retryEncounter, fieldVisit } from '../src/act/first-journey.js';
import { proveNights } from '../src/act/hold.js';
import { makeScene } from '../src/act/sim.js';

export function recording(id) {
  if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error('无效的记录名');
  const source = new URL('../docs/data/acceptance/' + id + '.json', import.meta.url);
  const { build, wish, answer, edits, sha256, beforeRetry, checks } = JSON.parse(fs.readFileSync(source, 'utf8'));
  const game = { camp: firstMap(answer), dungeons: {} };
  const version = (game, i, wish, before) => {
    const fingerprint = digest(game);
    if (fingerprint !== sha256[i]) throw new Error(id + ' 第 ' + i + ' 次修改与原试玩文件不符。请核对转换和修改记录。');
    return { build, game, version: i, fingerprint, wish, before, checks };
  };
  const before = beforeRetry && { start: { gold: beforeRetry.startGold }, line: { guard: beforeRetry.guard } };
  const rows = [version(game, 0, wish, before)];
  for (const [i, edit] of edits.entries()) {
    const from = rows.at(-1).game;
    const r = apply(from.camp.name, from, edit.changes);
    if (r.why) throw new Error(r.why);
    rows.push(version(r.game, i + 1, edit.wish, from.camp));
  }
  return rows;
}

// One strategy, in post order. With a partner the first tower is exchanged
// for a post, the recruitment reward applies and the hero stands where they
// caught it. Training and no-training use the same catch and post.
function stationary(camp, mode, nights) {
  const posts = piecesOf(camp, 'post');
  const tower = camp.line.builds[0];
  const first = camp.pieces.find((p) => p.pet);
  const bring = !!first && mode !== 'towers';
  const strategy = {
    fight: !tower,
    tree: (camp.grow?.tree || []).map((n) => n.id),
    prepare({ sc, partners, line, night }) {
      if (!bring) return;
      if (night === 1) meet(sc, partners, { first: first.id });
      if (!line.station(first.id, posts[0].id)) throw new Error('这条路线没能让伙伴驻守，缺少对照。');
    },
    plan: () => tower ? posts.slice(Number(bring)).map((p) => ({ post: p.id, what: tower.id })) : [],
    spend({ line, gold, partners, planned, night }) {
      const cost = tower?.upgrades?.[0]?.cost;
      for (const b of line.readout().put) if (!b.lv && gold() >= cost) line.upgrade(b.id);
      if (mode !== 'trained' || !planned) return;
      const pet = partners.readout().roster[0];
      if (pet.training < night && gold() >= camp.pets.cost) partners.train(pet.id);
    },
  };
  const rows = proveNights(R, camp, { nights, strategy, tries: 1, secs: 120 });
  return rows.map(({ night, held, timedOut, guard, put, tree, gold, pets }) => {
    const p = pets?.roster[0];
    const pet = p && { id: p.id, name: p.name, post: p.post, hits: p.hits, xp: p.xp, lv: p.lv, training: p.training,
      learned: p.learned, hpMax: p.hpMax, damage: +p.dmg.toFixed(2) };
    return { night, held, timedOut, guard: +guard.toFixed(2), put, tree, start: gold.start, spent: gold.spent, left: gold.left, pet };
  });
}

const piecesOf = (s, k) => s.pieces.filter((p) => p.kind === k);
// A counterfactual uses the same map and the existing component off switches.
// No re-generation, new enemies, compensation money or edits to the source.
export function withoutPlay(camp, drop) {
  if (camp.plays?.length === 1 && camp.plays.includes(drop)) throw new Error('至少保留一种玩法');
  const cut = playSwitches(camp).find((p) => p.id === drop);
  if (!cut) throw new Error('未声明移除方式 ' + drop);
  return withParts(camp, { ...camp.parts, ...Object.fromEntries(cut.parts.map((id) => [id, false])) });
}

// Retry the same purchase point in fresh worlds. Use the same first two
// individuals, route and combat orders, once with and once without hero blows.
// Training is also exercised through the actual profile in retryEncounter.
function comparePractice(camp, { id, opponent }) {
  const kind = camp.pets.kinds[camp.pieces.find((p) => p.id === id).type];
  const study = kind.skills[1];
  const choices = study ? ['keep', 'train', 'learn'] : ['keep', 'train'];
  function trial(choice, partnerOnly) {
    const sc = makeScene(R, camp, { combat: true });
    try {
      const pets = sc.mods.find((m) => m.id === 'pets');
      const first = meet(sc, pets, { first: id }).timeline[0];
      const member = () => pets.readout().roster.find((p) => p.id === id);
      const gold = () => sc.world.state.wallet.gold;
      const row = { choice, partnerOnly, id, opponent, gold: gold() };
      if (!first?.joinedAt || !member()) return { ...row, stop: '首只未入队' };
      if (choice === 'train' && !pets.train(id)) return { ...row, stop: '未能培养' };
      if (choice === 'learn' && !pets.equip(id, study.id)) return { ...row, stop: '未能学招' };
      const { lv, skill, dmg } = member();
      const start = sc.cb.time;
      const spent = row.gold - gold();
      const fight = meet(sc, pets, { first: opponent, partnerOnly }).timeline[0];
      return { ...row, spent, lv, skill, dmg, move: kind.skills.find((s) => s.id === skill)?.name,
        target: fight?.id, name: fight?.name, hits: fight?.hits, hit: fight?.partnerHit,
        seconds: fight?.dazedAt == null ? null : +(fight.dazedAt - start).toFixed(2),
        joined: !!fight?.joinedAt, stop: fight?.stop, heroHp: sc.cb.hero.hp, left: gold() };
    } finally { sc.cb.nav.dispose(); sc.phys.world.free(); }
  }
  return [true, false].flatMap((alone) => choices.map((choice) => trial(choice, alone)));
}

export function auditVersion(row, { nights = 0, expected = row.checks || [], isolate = false } = {}) {
  const { game, fingerprint = digest(game), version, before, build } = row;
  const camp = withParts(game.camp);
  const evidence = {};
  const limits = [];
  if (camp.plays?.includes('pets')) {
    try {
      evidence.journey = retryEncounter(R, camp);
      if (expected.some((k) => ['approach', 'petContact', 'waitHere', 'petFight'].includes(k))) {
        evidence.visit = fieldVisit(R, camp);
      }
      if (!camp.plays.includes('td') && expected.includes('training') && expected.includes('petFight') && evidence.visit?.fight)
        evidence.practice = comparePractice(camp, evidence.visit.fight);
      if (!evidence.journey?.caught) limits.push('按已知位置的路线未收下伙伴。');
    } catch (e) { limits.push('野外试跑未完成，' + e.message); }
  }
  if (nights && camp.plays?.includes('td')) {
    const disabled = camp.parts?.defences === false;
    if (!piecesOf(camp, 'post').length || (!disabled && !camp.line?.builds?.length) || camp.grow?.next)
      limits.push('固定阵位、单图对照不适用于这份作品。');
    else {
      const modes = disabled ? ['baseline'] : ['towers'];
      if (camp.plays.includes('pets')) modes.push(...(disabled ? ['trained'] : ['baseline','trained']));
      for (const mode of modes) {
        try {
          const rows = stationary(camp, mode, nights);
          if (rows.some(r => r.timedOut)) limits.push(mode + ' 试守超时。');
          else if (!disabled && rows.some(r => !r.put)) limits.push(mode + ' 未建成塔，不能推断难度。');
          else evidence[mode] = rows;
        } catch (e) { limits.push(mode + ' ' + e.message); }
      }
    }
  }
  const review = reviewExperience(camp, evidence, { expected, before: before && withParts(before) });
  if (digest(game) !== fingerprint) throw new Error('试玩改变了作品原始数据');
  // The same map with a new display name or description is still the same design.
  const { name, title, about, theme, ...rules } = game.camp;
  const design = digest({ camp: rules, dungeons: game.dungeons });
  const plays = camp.plays || [];
  const out = { title: row.name || camp.title, build, version, fingerprint, design, plays, nights, expected, review, limits, evidence };
  if (isolate) {
    if (plays.length < 2) throw new Error('移除对照需要多种玩法');
    out.without = plays.map((drop) => {
      const reduced = withoutPlay(camp, drop);
      const keep = experiencesFor(reduced.plays, expected);
      const control = auditVersion({ game: { ...game, camp: reduced } }, { nights, expected: keep });
      return { drop, from: fingerprint, ...control };
    });
  }
  return out;
}

const labels = { gap: '缺口', risk: '风险', unknown: '待测', observed: '事实' };
export function formatAudit(r) {
  return [
    [r.title, r.version == null ? '导入版' : ['首版', '追改一', '追改二'][r.version], r.fingerprint.slice(0, 12)].join(' · '),
    ...(r.factory?.edits || []).map((e, i) => '  第 ' + (i + 1) + ' 次追改实际涉及 ' + e.changed.join('、')),
    ...r.review.changes.map((x) => '  变动 ' + x),
    ...r.review.items.map((e) => '  ' + labels[e.status] + ' · ' + e.name + '（' + e.basis + '）' + e.fact + '\n    试玩时看 ' + e.ask),
    ...r.limits.map((x) => '  未覆盖 ' + x),
    '  未判定趣味或本人认可。试跑知道坐标，固定阵位策略只代表这些操作。',
  ].join('\n');
}

// The positional file is exported again after reopening. Read the snapshots
// separately so that neither a pasted digest nor an edit count proves a chain.
export function factoryRecord(manifest, reopened) {
  const data = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  const { origin, wish, calls, playableMs, interventions, promises, first, edits, reuse } = data;
  if (!Array.isArray(edits) || !Array.isArray(promises)) throw new Error('缺少愿望对照或追改清单');
  const read = (name) => {
    const file = parseWork(fs.readFileSync(path.resolve(path.dirname(manifest), name), 'utf8'));
    if (file.why) throw new Error(file.why);
    if (file.base !== reopened.base || file.build !== reopened.build) throw new Error('追改混用了不同底座或构建');
    return file.game;
  };
  let game = read(first);
  const original = digest(game);
  // Recompute each snapshot, including changes disabled by a part switch.
  const available = (g) => reviewExperience(withParts(g.camp)).items.filter((e) => e.status !== 'gap').map((e) => e.id);
  const initial = available(game);
  const steps = edits.map(({ file, request, actual, preserved, unintended }) => {
    const next = read(file);
    const changed = [];
    // Derive the actual changed fields, including edits to the same object.
    // The tester compares them with the request and records unintended effects.
    function compare(before, after, field) {
      if (before === after) return;
      if (before && after && typeof before === 'object' && typeof after === 'object'
        && Array.isArray(before) === Array.isArray(after)) {
        for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
          compare(before[key], after[key], field ? field + '.' + key : key);
        }
      } else changed.push(field);
    }
    compare(game, next, '');
    const step = { request, actual, preserved, unintended, changed, available: available(next), before: digest(game), after: digest(next) };
    game = next;
    return step;
  });
  if (digest(game) !== digest(reopened.game)) throw new Error('重开后的作品和最后一次追改不同');
  const { work, version, report, check, observed } = reuse || {};
  return { origin, wish, calls, playableMs, interventions, first: original, available: initial, edits: steps, reopened: digest(reopened.game),
    promises: promises.map(({ want, actual, result }) => ({ want, actual, result })),
    reuse: { work, version, report, check, observed } };
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    fixture: { type: 'string' }, version: { type: 'string' }, nights: { type: 'string', default: '0' },
    isolate: { type: 'boolean' }, expect: { type: 'string' }, factory: { type: 'string' }, save: { type: 'string' }, help: { type: 'boolean' },
  } });
  if (values.help) {
    console.log('node scripts/experience-audit.mjs [作品.glf.json | --fixture field|arena|hills] [--version 0|1|2] [--nights 0..10] [--expect explore,inventory] [--isolate] [--factory 创作记录.json] [--save 新文件.json]\n默认重放 field 三版。不联网。夜数为零时只核对作品和野外经历。');
    return;
  }
  const nights = Number(values.nights);
  if (!Number.isInteger(nights) || nights < 0 || nights > 10) throw new Error('夜数应为 0 到 10 的整数');
  if (positionals.length > 1 || (positionals.length && (values.fixture || values.version != null))) throw new Error('选择一个导出文件或一组记录');
  if (values.factory && !positionals.length) throw new Error('工厂实测需要重开后导出的作品，不能使用历史回复');
  let rows;
  if (positionals.length) {
    const file = parseWork(fs.readFileSync(positionals[0], 'utf8'));
    if (file.why) throw new Error(file.why);
    rows = [file];
  } else {
    rows = recording(values.fixture || 'field').filter((row) => values.version == null || String(row.version) === values.version);
    if (!rows.length) throw new Error('这份记录没有该版本');
  }
  const expected = [...new Set([...(rows[0].checks || []), ...(values.expect?.split(',') || [])])];
  await R.init();
  const results = []; const runtime = runtimeId();
  for (const row of rows) {
    const result = auditVersion(row, { nights, expected, isolate: values.isolate });
    if (values.factory) result.factory = factoryRecord(values.factory, row);
    const r = receipt(runtime, result);
    results.push(r);
    console.log(formatAudit(r));
    for (const control of r.without || []) console.log('移除' + PLAYS[control.drop].name + '以后\n' + formatAudit(control));
  }
  if (values.save) fs.writeFileSync(values.save, JSON.stringify({ nights, expected, results }, null, 2) + '\n', { flag: 'wx' });
  if (results.flatMap((r) => [r, ...(r.without || [])]).some((r) => r.limits.length || (values.expect && r.review.items.some((e) =>
    r.expected.includes(e.id) && ['gap', 'unknown'].includes(e.status))))) process.exitCode = 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
