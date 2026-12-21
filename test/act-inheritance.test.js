// Regressions for the factory boundary. These are fixtures, never approval
// of a draft, a difficulty setting or a newly generated work.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { workFile, parseWork } from '../platform/src/works.js';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { fTarget, fSpot, fAction, stepMods } from '../src/act/mods/index.js';
import { reviewExperience } from '../src/act/experience.js';
import { firstMap } from '../src/act/first-layout.js';
import { FIRST_EXAMPLE } from '../src/act/first-example.js';
import { apply } from '../src/act/remake.js';
import { experiencesFor } from '../src/act/plays.js';
import { BEHAVE } from '../src/act/behave.js';
import { CATCH } from '../src/act/mods/catch.js';
import { fieldVisit } from '../src/act/first-journey.js';
import { checkPets } from '../src/act/crew.js';
import { auditVersion, withoutPlay, factoryRecord } from '../scripts/experience-audit.mjs';
import { assessReceipt, receipt, digest, inspectReceipt } from '../scripts/review-receipt.mjs';
import { readPlan } from '../scripts/plan.mjs';
import { qualification, selectionErrors } from '../scripts/plan-review.mjs';
import { editGaps } from '../scripts/factory.mjs';

await R.init();
const read = (file) => JSON.parse(fs.readFileSync(new URL('../' + file, import.meta.url)));
const field = () => read('docs/data/acceptance/grove-field.glf.json').game;
const enable = (game, v = 'field') => {
  const id = game.camp.name;
  const change = apply(id, game, [{ op: 'set', of: 'pets', id, k: 'orders', v }]);
  assert.ifError(change.why);
  return change.game;
};
const select = (r, id) => r.items.find((e) => e.id === id)?.status;
const expected = ['approach', 'petContact', 'waitHere', 'petFight'];

test('the rejected first encounter cannot be replaced by an awake target further away', () => {
  const old = field();
  const report = auditVersion({ game: old }, { expected });
  assert.equal(report.evidence.visit.opening.direct, true);
  assert.equal(report.evidence.journey.timeline[0].asleep, false);
  assert.equal(select(report.review, 'approach'), 'risk');
  assert.equal(select(report.review, 'petContact'), 'gap');
  assert.equal(select(report.review, 'waitHere'), 'gap');
  assert.equal(select(report.review, 'petFight'), 'observed');
  const quick = read('src/act/levels/grove.json');
  const chosen = reviewExperience(quick);
  for (const id of ['approach', 'petContact', 'waitHere']) assert.equal(select(chosen, id), undefined);
  assert.equal(select(reviewExperience(quick, {}, { expected }), 'approach'), 'gap');
  assert.ok(checkPets({ ...quick, pets: { ...quick.pets, orders: 'bogus' } }).length);
});

test('changing the directions preserves a backpack while disabling goods is reported', () => {
  const { camp } = field();
  const exact = { ...camp, pets: { ...camp.pets, tracking: 'exact' } };
  const review = (s) => reviewExperience(s, {}, { expected: ['inventory'] });
  assert.equal(select(review(exact), 'explore'), undefined);
  assert.equal(select(review(exact), 'inventory'), 'unknown');
  for (const broken of [{ ...exact, items: [] }, { ...exact, parts: { goods: false } }])
    assert.equal(select(review(broken), 'inventory'), 'gap');
});

test('the same starter can require approach via ordinary individual edits', () => {
  const game = enable(field());
  const edit = (k, v) => ({ op: 'set', of: 'wild', id: 'grove|bank', k, v });
  const result = apply('grove', game, [edit('resting', 'no'), edit('z', -4)]);
  assert.ifError(result.why);
  const camp = result.game.camp;
  const visit = fieldVisit(R, camp);
  assert.ok(!visit.opening.direct && visit.opening.attempt.hits > 0);
  assert.equal(visit.opening.attempt.id, visit.contact.id);
  const report = reviewExperience(camp, { visit }, { expected });
  for (const id of expected) assert.equal(select(report, id), 'observed', id);
});

test('first map, component edit and two different worlds use the same orders and actual skill hits', () => {
  const original = field();
  const next = enable(original);
  assert.equal(original.camp.pets.orders, undefined);
  assert.deepEqual(enable(next, 'menu').camp.pets, { ...original.camp.pets, orders: 'menu' });
  const compact = reviewExperience(enable(next, 'menu').camp, {}, { expected });
  assert.equal(select(compact, 'petContact'), 'gap');
  assert.equal(select(compact, 'waitHere'), 'unknown');
  const combo = firstMap({ ...FIRST_EXAMPLE, plays: ['td', 'pets'], pets: { ...FIRST_EXAMPLE.pets, orders: 'field' } });
  assert.equal(combo.pets.orders, 'field');
  const originalId = digest(combo);
  for (const camp of [next.camp, combo, withoutPlay(combo, 'td')]) {
    const visit = fieldVisit(R, camp);
    const result = (v) => reviewExperience(camp, { visit: v }, { expected });
    const observed = result(visit);
    for (const id of ['petContact', 'waitHere', 'petFight']) assert.equal(select(observed, id), 'observed', id);
    // Keep the right label. Change only the recipient, position or effect.
    assert.equal(select(result({ ...visit, contact: { ...visit.contact, opened: 'wrong' } }), 'petContact'), 'gap');
    for (const broken of [{ waiting: false }, { post: 'east' }, { drift: 8 }, { returned: false }]) {
      assert.equal(select(result({ ...visit, wait: { ...visit.wait, ...broken } }), 'waitHere'), 'gap');
    }
    assert.equal(select(result({ ...visit, fight: { ...visit.fight, hit: { ...visit.fight.hit, dmg: 0 } } }), 'petFight'), 'unknown');
    assert.equal(select(result({ ...visit, contact: { ...visit.contact, id: 'other' } }), 'petFight'), 'unknown');
  }
  const solo = withoutPlay(combo, 'pets');
  assert.deepEqual(solo.plays, ['td']);
  assert.equal(solo.pets, undefined);
  assert.equal(solo.pieces.some((p) => p.pet), false);
  for (const k of ['line', 'waves', 'grow', 'harder']) assert.deepEqual(solo[k], combo[k]);
  assert.equal(digest(combo), originalId);
});

test('waiting is independent of a post, survives distance and is released on a new order', () => {
  const camp = read('src/act/levels/beacon.json');
  camp.pets.orders = 'field';
  const sc = makeScene(R, camp, { combat: true });
  try {
    const pet = sc.mods.find((m) => m.id === 'pets');
    const line = sc.mods.find((m) => m.id === 'line');
    const readPet = () => pet.readout().roster[0];
    const press = () => run(sc, 0.2, (t) => ({ talk: t > 0.04 && t < 0.08 }));
    press();
    assert.equal(fAction(sc.mods), '下令');
    press();
    const index = pet.choice().options.findIndex((o) => o.name === '留在原地');
    assert.ok(index >= 0);
    pet.choose(index);
    const { id, at } = readPet();
    sc.ch.teleport([at[0] + 26, at[1], at[2]]);
    run(sc, 0.2);
    assert.ok(readPet().waiting);
    assert.ok(Math.hypot(readPet().at[0] - at[0], readPet().at[2] - at[2]) < 1);
    assert.equal(pet.spot(), null);
    assert.ok(line.station(id, 'east'));
    assert.equal(readPet().post, 'east');
    assert.ok(!readPet().waiting);
    assert.ok(pet.recall(id));
    assert.equal(readPet().post, null);
    assert.ok(line.build('east', 'reed'));
  } finally { sc.cb.nav.dispose(); sc.phys.world.free(); }
});

test('a companion stopping naturally after a walk can still be addressed outside catching distance', () => {
  const sc = makeScene(R, enable(field()).camp, { combat: true });
  try {
    const pet = sc.mods.find((m) => m.id === 'pets');
    const press = () => run(sc, 0.15, (t) => ({ talk: t > 0.04 && t < 0.08 }));
    press();
    pet.cancel();
    run(sc, 1.2, () => ({ move: [0, -1] }));
    run(sc, 2);
    const p = pet.readout().roster[0];
    const d = Math.hypot(p.at[0] - sc.ch.feet[0], p.at[2] - sc.ch.feet[2]);
    assert.ok(d > CATCH.reach && d <= BEHAVE.followNear, d);
    assert.equal(fAction(sc.mods), '下令');
    press();
    assert.equal(pet.readout().detail, p.id);
  } finally { sc.cb.nav.dispose(); sc.phys.world.free(); }
});

test('wake health is per encounter, optional and applied once after missing a real stun', () => {
  for (const pct of [undefined, 0, 55, 100]) {
    const data = structuredClone(FIRST_EXAMPLE);
    Object.assign(data.partners[0], { resting: false, dazed: 1, foeHp: 7 });
    if (pct != null) data.partners[0].wakeHpPct = pct;
    const camp = firstMap(data);
    const sc = makeScene(R, camp, { combat: true });
    try {
      const f = sc.cb.foes.find((f) => f.pet);
      assert.equal(fAction(sc.mods), '怎么捉');
      const strike = (dmg) => sc.cb.strike(f.id, { dmg }, sc.ch.feet);
      strike(20);
      assert.equal(fAction(sc.mods), '捉住');
      run(sc, 0.5);
      assert.equal(f.hp, 1);
      const wake = run(sc, 0.9).flatMap((t) => t.mods || []).find((e) => e.type === 'escaped');
      const hp = pct ? Math.ceil(f.hpMax * pct / 100) : 1;
      assert.equal(f.hp, hp);
      assert.equal(wake.id, f.id);
      assert.ok(!sc.mods.find((m) => m.id === 'pets').readout().roster.length);
      if (pct) {
        // A later transient stun without exhaustion must not restore it again.
        strike(1);
        sc.mods.react.emit({ on: 'blast', at: f.ch.feet, only: [f.id], secs: 0.3, dmg: 0 });
        assert.ok(f.dazed > 0);
        run(sc, 0.75);
        assert.ok(!(f.dazed > 0));
        assert.equal(f.hp, hp - 1);
      }
    } finally { sc.cb.nav.dispose(); sc.phys.world.free(); }
  }
});

test('a follower never steals another interaction, prompt and actual recipient agree', () => {
  const hits = [];
  const actor = (name, d, fallback = false) => ({
    act: () => name, spot: () => ({ name }), fallback, reach: () => d,
    step(dt, i) { if (i.talkPressed) hits.push(name); },
  });
  const friend = actor('伙伴', 0.4, true);
  const box = actor('行装箱', 1.5);
  for (const mods of [[friend, box], [box, friend]]) {
    assert.equal(fTarget(mods), box);
    assert.equal(fSpot(mods).name, '行装箱');
    assert.equal(fAction(mods), '行装箱');
    stepMods(mods, 1 / 60, { talkPressed: true });
  }
  assert.deepEqual(hits, ['行装箱', '行装箱']);
});

test('qualification inherits the two solo choices and only the interaction leaves with either side', () => {
  const plan = readPlan();
  const find = (id) => plan.items.find((it) => it.id === id);
  const pet = find('SB.6c').acceptance.捉宠养成;
  assert.ok(pet.feedback.some((r) => r.work === '风铃原野·寻踪' && r.version.startsWith('0b2370ad') && r.decision === 'rejected'));
  const union = find('SB.6d').acceptance.带伙伴守夜;
  assert.deepEqual(new Set(union.checks), new Set([...pet.checks, ...find('SB.5c').acceptance.固定塔位.checks, 'together']));
  assert.deepEqual(experiencesFor(['pets'], union.checks), pet.checks);
  assert.deepEqual(experiencesFor(['td'], union.checks), ['defence', 'nextNight']);
  union.checks = union.checks.filter((k) => k !== 'waitHere');
  assert.match(qualification(plan).errors.join(), /SB.6d.*漏验已选经历 waitHere/);
  pet.checks = pet.checks.filter((k) => k !== 'waitHere');
  assert.match(qualification(plan).errors.join(), /SB.6c.*漏验已选经历 waitHere/);
  assert.ok(selectionErrors('solo', { ...pet, omit: [{ id: 'waitHere' }] }).length);
  assert.deepEqual(selectionErrors('solo', { ...pet, omit: [
    { id: 'waitHere', by: 'user', source: '测试要求', reason: '本局只要跟随' }] }), []);
});

test('an intermediate loss is visible even after restoration, deliberate changes need provenance', () => {
  const record = { checks: ['defence', 'petContact'] };
  const full = record.checks;
  const snapshots = { available: full, edits: [{ request: '先关掉当面下令', available: ['defence'] }, { request: '再打开', available: full }] };
  assert.match(editGaps(record, snapshots).join(), /第 1 次追改丢失已选经历 petContact/);
  record.transitions = snapshots.edits.map(({ request }, i) => ({ edit: i + 1, request, source: '测试要求', by: 'user',
    id: 'petContact', action: i ? 'add' : 'remove' }));
  assert.deepEqual(editGaps(record, snapshots), []);
  record.transitions[1].request = '改颜色';
  assert.ok(editGaps(record, snapshots).length);
});

test('derive the loss from exported works even when start and end match', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glf-edits-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const game = enable(field());
  const write = (name, game) => {
    const { body } = workFile({ base: 'grove', name: '同行' }, game, 'regression');
    fs.writeFileSync(path.join(dir, name), body);
    return parseWork(body);
  };
  const reopened = write('original', game);
  write('middle', enable(game, 'menu'));
  const manifest = path.join(dir, 'edits.json');
  fs.writeFileSync(manifest, JSON.stringify({ first: 'original', promises: [], edits: [
    { file: 'middle', request: '改颜色' }, { file: 'original', request: '换回来' },
  ] }));
  const run = factoryRecord(manifest, reopened);
  assert.equal(run.first, run.reopened);
  assert.deepEqual(editGaps({ checks: ['petContact', 'waitHere'] }, run), ['第 1 次追改丢失已选经历 petContact']);
});

test('replay the combined work and both independent controls without changing its data', () => {
  const dir = 'docs/data/acceptance/retention/';
  const { game } = read(dir + 'combined.glf.json');
  const { results, expected } = read(dir + 'combined.json');
  const saved = results[0];
  const record = { version: saved.revision, work: saved.title, checks: expected, plays: game.camp.plays };
  const { gaps, observations } = assessReceipt(results, record);
  // Equal survival is optional feedback. Direct capture still skips the
  // selected approach both in the combined version and without defence.
  assert.deepEqual(gaps, ['初遇反应风险待回应', '移除塔防后初遇反应风险待回应']);
  assert.deepEqual(observations.map((o) => o.key).sort(), [
    'capture', 'defence', 'nextNight', 'together', 'training',
    'without.pets.defence', 'without.pets.nextNight', 'without.td.capture', 'without.td.training',
  ]);
  const replay = auditVersion({ game }, { expected, isolate: true });
  assert.equal(digest(game), saved.fingerprint);
  assert.deepEqual(replay.without.map((v) => v.drop), game.camp.plays);
  for (const control of replay.without) {
    const prior = saved.without.find((v) => v.drop === control.drop);
    assert.equal(control.from, replay.fingerprint);
    assert.equal(control.fingerprint, prior.fingerprint);
    assert.deepEqual(control.expected, prior.expected);
    assert.ok(!control.expected.includes('together'));
    if (control.drop === 'td') assert.equal(select(control.review, 'waitHere'), 'observed');
    else assert.equal(control.evidence.visit, undefined);
  }
});

test('a favourable outcome cannot replace missing actions in a combination or its controls', () => {
  const [saved] = read('docs/data/acceptance/retention/combined.json').results;
  const { runtime, revision, ...data } = structuredClone(saved);
  delete data.evidence.baseline[0].pet.post;
  const solo = (drop) => data.without.find((r) => r.drop === drop).evidence;
  const { timeline, management } = solo('td').journey;
  delete timeline[0].wokeAt;
  management.training.after = { ...management.training.before, lv: management.training.before.lv + 1 };
  solo('pets').towers[1].night = 1;
  const row = receipt(runtime, data);
  const { gaps } = assessReceipt([row], {
    work: row.title, version: row.revision, plays: row.plays, checks: row.expected,
  });
  for (const name of ['伙伴与守夜', '移除塔防后收服', '移除塔防后培养', '移除捉宠养成后下一夜'])
    assert.ok(gaps.includes(name + '缺失或未验证'), gaps.join('、'));
});

test('a combined result needs two independent removal controls, even if every button is reported', () => {
  const plays = ['td', 'pets'], checks = ['defence', 'petContact', 'together'];
  const evidence = (plays, expected) => ({ plays, expected, review: { items: expected.map((id) => ({
    id, name: id, status: 'observed', expected: true, fact: '测试输入', ask: '改变了什么？',
  })) } });
  const fingerprint = digest('combined');
  const without = plays.map((drop) => {
    const rest = plays.filter((p) => p !== drop);
    return { drop, from: fingerprint, fingerprint: digest(drop), ...evidence(rest, experiencesFor(rest, checks)) };
  });
  const gaps = (variants) => {
    const row = receipt(digest('runtime'), { title: 'test', fingerprint, without: variants, ...evidence(plays, checks) });
    return inspectReceipt([row], { work: row.title, version: row.revision, checks, plays });
  };
  assert.deepEqual(gaps(without), []);
  assert.match(gaps(without.slice(0, 1)).join(), /移除捉宠养成后缺同版对照/);
  assert.match(gaps([without[0], without[0]]).join(), /缺同版对照/);
  const variant = structuredClone(without);
  variant[0].review.items[0].status = 'risk';
  const row = receipt(digest('runtime'), { title: 'test', fingerprint, without: variant, ...evidence(plays, checks) });
  const rec = { work: row.title, version: row.revision, checks, plays };
  const answer = { ...rec, by: 'user', addressed: { 'without.td.petContact': '测试输入' } };
  const resolved = (a) => inspectReceipt([row], { ...rec, feedback: [a] });
  assert.deepEqual(resolved(answer), []);
  for (const different of [{ version: 'other' }, { work: 'other' }, { by: 'agent' }, { addressed: { petContact: '测试输入' } }])
    assert.match(resolved({ ...answer, ...different }).join(), /移除塔防后petContact风险待回应/);
  without[0].expected = [];
  assert.match(gaps(without).join(), /移除塔防后petContact缺失/);
});
