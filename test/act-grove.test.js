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
