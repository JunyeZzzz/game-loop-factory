// The field draft is an imported solo game, with the original kept as a compact alternative.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { parseWork } from '../platform/src/works.js';
import { digest, verifyReceipt } from '../scripts/review-receipt.mjs';
import { reviewExperience } from '../src/act/experience.js';
import { makeScene, run } from '../src/act/sim.js';
import { meet } from '../src/act/first-journey.js';
import { readSave, writeSave } from '../src/act/save.js';
import { apply } from '../src/act/remake.js';

await R.init();
const read = (name) => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const file = parseWork(read('docs/data/acceptance/grove-field.glf.json'));
assert.ifError(file.why);
const { camp } = file.game;
const { results, expected } = JSON.parse(read('docs/data/acceptance/grove-field.json'));

test('the field report covers the exported work, including a missed catch and reopened profile', () => {
  const { row, error } = verifyReceipt(results, { work: file.name, version: results[0].revision });
  assert.ifError(error);
  assert.equal(row.fingerprint, digest(file.game));
  assert.deepEqual(row.limits, []);
  const j = row.evidence.journey;
  assert.ok(j.timeline[0].missed && j.timeline[0].wokeAt < j.timeline[0].joinedAt);
  assert.equal(j.management.action, 'bag');
  assert.match(j.management.detail.about, /生命 .*经验 .*当前伤害 .*秒一次/s);
  assert.deepEqual(expected, ['explore', 'capture', 'inventory', 'profile', 'training']);
  for (const device of ['desktop', 'touch']) {
    const trace = JSON.parse(read('docs/data/acceptance/grove-field/' + device + '.json'));
    assert.equal(trace.fingerprint, row.fingerprint);
    assert.equal(trace.device, device);
    for (const k of ['team', 'seen', 'equip', 'gold', 'run', 'stamina', 'tea', 'opened']) {
      assert.deepEqual(trace.reopened[k], trace.worn[k], k);
    }
  }
});

test('removing the bag or habitat clues is flagged only when the creator asked for it', () => {
  const simple = JSON.parse(read('src/act/levels/grove.json'));
  const selected = (s, options) => reviewExperience(s, {}, options).items;
  const get = (items, id) => items.find((v) => v.id === id);
  for (const id of ['explore', 'inventory']) {
    assert.equal(get(selected(simple), id), undefined);
    assert.equal(get(selected(simple, { expected }), id).status, 'gap');
    assert.ok(get(selected(camp), id));
  }
  assert.equal(camp.start.gold, simple.start.gold);
  assert.deepEqual(camp.pets, { ...simple.pets, tracking: 'habitat', welcome: 'choose' });
});

function collectWith(choice) {
  const sc = makeScene(R, structuredClone(camp), { combat: true });
  const pets = sc.mods.find((m) => m.id === 'pets');
  try {
    assert.equal(meet(sc, pets, { first: 'bank', inspect: true }).caught, 1);
    assert.equal(sc.world.state.wallet.gold, 45);
    assert.equal(pets.guide().why, 'habitat');
    assert.equal(pets.guide().at, undefined);
    if (choice === 'train') assert.ok(pets.train('bank'));
    if (choice === 'snow') assert.ok(pets.equip('bank', 'snow'));
    // The same route knows both positions. No claim about search time or preferred play.
    const next = meet(sc, pets, { first: 'grove', count: 2 });
    run(sc, 0.1);
    const { roster, complete } = pets.readout();
    assert.deepEqual(next.timeline.map((e) => e.id), ['grove', 'crystal']);
    assert.equal(next.caught, 3);
    assert.equal(roster.length, 3);
    const { lv, hpMax, dmg, skill, hits, damage } = roster.find((p) => p.id === 'bank');
    return { gold: sc.world.state.wallet.gold, lv, hpMax, dmg, skill, hits, damage, complete,
      joined: next.timeline.map((e) => e.joinedAt) };
  } finally { sc.cb.nav.dispose(); sc.phys.world.free(); }
}

test('one wallet can pay for training, change the opening skill, or keep the money for later', (t) => {
  const keep = collectWith('keep');
  const train = collectWith('train');
  const snow = collectWith('snow');
  t.diagnostic(JSON.stringify({ keep, train, snow }));
  assert.equal(keep.gold - train.gold, 25);
  assert.equal(keep.gold - snow.gold, 35);
  assert.ok(train.hpMax > keep.hpMax && train.dmg > keep.dmg);
  assert.equal(train.skill, keep.skill);
  assert.equal(snow.skill, 'snow');
  assert.equal(snow.lv, keep.lv);
  assert.ok(train.complete && snow.complete);
});

const evidence = (name) => JSON.parse(read('docs/data/acceptance/retry/' + name + '.json'));
const retry = parseWork(read('docs/data/acceptance/retry/again.glf.json'));
assert.ifError(retry.why);

test('the retry draft is reproducible from ordinary edits and preserves two real capture windows on both controls', () => {
  const old = parseWork(read('docs/data/acceptance/retention/pursue.glf.json'));
  const edit = apply(old.base, old.game, evidence('edits'));
  assert.ifError(edit.why);
  const { title, about } = retry.game.camp;
  assert.deepEqual({ ...edit.game, camp: { ...edit.game.camp, title, about } }, retry.game);
  verifyBothInputs('', retry.game);
});

function verifyBothInputs(dir, game) {
  const traces = ['desktop', 'touch'].map(input => evidence(dir + input));
  for (const r of traces) {
    assert.equal(r.fingerprint, digest(game));
    assert.ok(!r.spawn.target && !r.spawn.dazed);
    assert.equal(r.woke.hp, r.spawn.hp);
    assert.equal(r.woke.dazed, false);
    assert.ok(r.firstHits.length > 1 && r.secondHits.length > 1);
    assert.equal(r.drift, 0);
    assert.ok(r.separation > r.orderDistance);
    assert.match(r.before, /原地等候/);
    assert.match(r.recalled, /跟随/);
    for (const k of ['team', 'seen', 'equip', 'gold', 'run', 'stamina', 'tea', 'opened'])
      assert.deepEqual(r.reopened[k], r.worn[k]);
  }
  return traces;
}

test('the published field preserves the retry rules and both controls can keep a partner through reload', () => {
  const field = parseWork(read('docs/data/acceptance/retry/field/companion.glf.json'));
  assert.ifError(field.why);
  const { presentation, ...camp } = field.game.camp;
  assert.equal(presentation.style, 'valley');
  assert.deepEqual({ ...field.game, camp }, retry.game);
  const { results } = evidence('field/visit');
  const { row, error } = verifyReceipt(results, { work: field.name, version: results[0].revision });
  assert.ifError(error);
  assert.equal(row.fingerprint, digest(field.game));
  assert.equal(row.review.items.length, 9);
  assert.ok(row.review.items.every(i => i.status === 'observed'));
  const traces = verifyBothInputs('field/', field.game);
  assert.deepEqual(traces.map(t => t.device), ['desktop', 'touch']);
  assert.match(traces[0].bundle, /^[a-f0-9]{64}$/);
  assert.ok(traces.every(t => t.drawing === 'cel' && t.bundle === traces[0].bundle));
});

test('training evidence needs the same individual, cost and target, with the hero idle and fighting', () => {
  const report = evidence('again');
  const { row, error } = verifyReceipt(report.results, { work: retry.name, version: report.results[0].revision });
  assert.ifError(error);
  assert.equal(row.fingerprint, digest(retry.game));
  const { visit, journey, practice } = row.evidence;
  assert.equal(visit.opening.attempt.id, journey.timeline[0].id);
  assert.ok(journey.timeline[0].retry.hits > 1);
  const compare = (change) => {
    const copy = structuredClone(row.evidence);
    change?.(copy.practice);
    return reviewExperience(retry.game.camp, copy, { expected: row.expected }).items.find((r) => r.id === 'training');
  };
  assert.equal(practice.length, 6);
  assert.equal(compare().status, 'observed');
  const hits = (alone) => practice.filter((r) => r.partnerOnly === alone).map((r) => r.hits);
  assert.deepEqual(hits(true), [3, 2, 3]);
  assert.deepEqual(hits(false), [2, 2, 2]);
  assert.equal(compare((rows) => { rows[1].spent = 0; }).status, 'gap');
  assert.equal(compare((rows) => { rows[1].target = 'other'; }).status, 'unknown');
  assert.equal(compare((rows) => { rows[1].hit.by = 'hero'; }).status, 'unknown');
  assert.equal(compare((rows) => rows.splice(3)).status, 'unknown');
  assert.equal(compare((rows) => {
    for (const [keep, paid] of [[rows[0], rows[1]], [rows[3], rows[4]]]) {
      paid.hits = keep.hits; paid.seconds = keep.seconds; paid.heroHp = keep.heroHp;
    }
  }).status, 'risk');
});

test('after defeat the same partner, investment and experience survive respawn and reload before collecting the others', (t) => {
  const s = retry.game.camp;
  function scene(meta, fn) {
    const sc = makeScene(R, s, { combat: true, meta });
    try { return fn(sc, sc.mods.find((m) => m.id === 'pets')); }
    finally { sc.cb.nav.dispose(); sc.phys.world.free(); }
  }
  for (const choice of ['keep', 'train', 'learn']) {
    const data = new Map();
    const storage = { getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
    const snapshot = (sc, pets) => {
      const { id, xp, training, lv, skill, learned } = pets.readout().roster[0];
      return { id, xp, training, lv, skill, learned, gold: sc.world.state.wallet.gold };
    };
    const before = scene(undefined, (sc, pets) => {
      assert.equal(meet(sc, pets, { first: 'bank' }).caught, 1);
      if (choice === 'train') assert.ok(pets.train('bank'));
      if (choice === 'learn') assert.ok(pets.equip('bank', 'snow'));
      const failed = meet(sc, pets, { first: 'crystal', partnerOnly: true });
      assert.equal(failed.timeline[0].stop, '人物倒地');
      assert.equal(sc.cb.hero.hp, 0);
      const saved = snapshot(sc, pets);
      assert.ok(saved.xp > 0);
      run(sc, 4);
      assert.equal(sc.cb.hero.hp, sc.cb.hero.hpMax);
      assert.deepEqual(snapshot(sc, pets), saved);
      assert.ok(writeSave(storage, 'grove', sc.world.meta()));
      return saved;
    });
    scene(readSave(storage, 'grove').meta, (sc, pets) => {
      run(sc, 0.2);
      assert.deepEqual(snapshot(sc, pets), before);
      assert.equal(sc.mods.find((m) => m.id === 'catch').readout().left.includes('bank'), false);
      for (const first of ['grove', 'crystal']) {
        const next = meet(sc, pets, { first }).timeline[0];
        assert.equal(next.id, first);
        assert.ok(next.joinedAt);
      }
      const { roster, complete } = pets.readout();
      assert.deepEqual(roster.map((p) => p.id), ['bank', 'grove', 'crystal']);
      assert.equal(complete, choice !== 'keep');
      const gold = sc.world.state.wallet.gold;
      t.diagnostic(JSON.stringify({ choice, before, gold, complete }));
      if (choice === 'keep') {
        assert.ok(pets.train('bank'));
        assert.ok(pets.readout().complete);
      }
    });
  }
});

test('browsing cannot reveal unseen models or spend gold, rejected training leaves the companion intact', () => {
  const sc = makeScene(R, structuredClone(camp), { combat: true });
  const pets = sc.mods.find(m => m.id === 'pets');
  try {
    assert.equal(meet(sc, pets, { first: 'bank', inspect: true }).caught, 1);
    pets.useGallery(true);
    pets.open();
    const gallery = () => pets.choice().collection;
    assert.equal(gallery().entries.length, 1);
    pets.browse('book');
    const unknown = gallery().entries.findIndex(e => e.name === '未发现');
    assert.ok(unknown >= 0);
    const original = structuredClone(sc.world.state.crew);
    pets.browse(unknown);
    assert.equal(gallery().entries[gallery().index].model, null);
    assert.ok(!pets.choice().options.some(o => o.role === 'train'));
    pets.browse('bag');
    pets.browse(0);
    assert.deepEqual(sc.world.state.crew, original);
    assert.equal(gallery().gold, 45);
    const train = () => pets.choose(pets.choice().options.findIndex(o => o.role === 'train'));
    train();
    assert.equal(gallery().feedback.ok, true);
    assert.equal(gallery().gold, 20);
    const improved = gallery().entries[0];
    train();
    assert.equal(gallery().feedback.ok, false);
    assert.match(gallery().feedback.message, /还差 5 金/);
    assert.deepEqual(gallery().entries[0], improved);
    assert.equal(gallery().gold, 20);
    pets.useGallery(false);
    assert.ok(!pets.choice().collection);
    assert.ok(pets.choice().options.some(x => x.role === 'train'));
  } finally { sc.cb.nav.dispose(); sc.phys.world.free(); }
});
