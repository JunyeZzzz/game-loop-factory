import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import R from '@dimforge/rapier3d-compat';
import { appearance, STYLES, signalOf } from '../src/act/presentation.js';
import { landscape } from '../src/act/artworld.js';
import { companions } from '../src/act/artactors.js';
import { createMade } from '../src/act/made.js';
import { buildLevel } from '../src/act/level.js';
import { digest } from '../scripts/review-receipt.mjs';
import { makeScene, run } from '../src/act/sim.js';

await R.init();
const read = path => JSON.parse(fs.readFileSync(new URL('../' + path, import.meta.url)));
const camp = read('docs/data/acceptance/retry/again.glf.json').game.camp;
const other = read('src/act/levels/beacon.json');
const art = read('docs/data/art/shore.json');

test('styles keep only the requested part, plain is always available and invalid selections fall back', () => {
  const locked = appearance('snow', 'meadow');
  assert.equal(locked.world, STYLES.snow);
  assert.equal(locked.companion, STYLES.meadow);
  const off = appearance('plain', locked.pin);
  assert.equal(off.world, null);
  assert.equal(off.companion, null);
  assert.deepEqual(appearance('snow', off.pin), locked);
  assert.equal(appearance('snow', 'unknown').companion, STYLES.snow);
  assert.equal(appearance('__proto__').world, null);
  assert.equal(appearance('unknown').world, null);
});

test('a missing or incompatible piece stays visible, the original land and gameplay never change', () => {
  const s = structuredClone(camp);
  const level = buildLevel(s);
  const baseline = structuredClone({ solids: level.solids.filter(o => o.shape !== 'mesh'), props: level.props, waters: level.waters });
  const [terrain] = level.terrains;
  const heights = terrain.h.slice();
  for (const style of Object.values(STYLES)) {
    const a = landscape(level, style, art.pieces);
    assert.equal(a.treeIds.size, 17);
    assert.deepEqual([...a.replacements].map(o => o.id).sort(), Object.keys(art.pieces).sort());
    const first = Object.keys(art.pieces)[0];
    const b = landscape(level, style, { ...art.pieces, [first]: 'missing', bellTop0: 'crystal' });
    assert.deepEqual([...b.replacements].map(o => o.id).sort(), Object.keys(art.pieces).filter(k => ![first, 'bellTop0'].includes(k)).sort());
    const cam = new THREE.PerspectiveCamera();
    b.frame(cam, 1 / 60);
    assert.ok(b.root.children[0].geometry.attributes.position.array.every(Number.isFinite));
  }
  assert.deepEqual({ solids: level.solids.filter(o => o.shape !== 'mesh'), props: level.props, waters: level.waters }, baseline);
  assert.deepEqual(terrain.h, heights);
  assert.deepEqual(s, camp);
});

test('an identical skin respects awake and sleeping starts, including the actual interaction outcome', () => {
  for (const [spec, expected, joined] of [[camp, 'alert', 0], [other, 'asleep', 1]]) {
    const [x, y, z] = spec.pieces.find(p => p.id === 'bank').at;
    const sc = makeScene(R, structuredClone(spec), { combat: true, at: [x, y, z - 1.3] });
    try {
      const pets = sc.mods.find(m => m.id === 'pets');
      const f = sc.cb.foes.find(a => a.id === 'bank');
      const cat = sc.mods.find(m => m.id === 'catch');
      run(sc, 1 / 60);
      assert.equal(pets.presentation(f), expected);
      assert.equal(cat.act(), joined ? '捉住' : '怎么捉');
      for (const a of sc.cb.foes.filter(o => !o.pet)) assert.equal(pets.presentation(a), null);
      const before = JSON.stringify(sc.world.state);
      for (const style of ['meadow', 'snow', 'plain']) {
        if (appearance(style).world) assert.ok(signalOf(pets.presentation(f), f.dazed, cat.candidate() === f.id));
      }
      assert.equal(JSON.stringify(sc.world.state), before);
      run(sc, 0.2, t => ({ talk: t > 0.04 && t < 0.08 }));
      assert.equal(pets.readout().roster.length, joined);
      if (joined) assert.equal(pets.presentation(f), null);
      else {
        f.obscured = true;
        assert.equal(pets.presentation(f), null);
      }
    } finally { sc.phys.world.free(); }
  }
});

test('the remaining time and interaction distance are independent cues', () => {
  assert.equal(signalOf('dazed', 3.17, false).label, '靠近再捉 4秒');
  assert.equal(signalOf('dazed', 0.16, true).label, '可捉 1秒');
  assert.equal(signalOf('awake', 0, true).label, '清醒');
  assert.equal(signalOf('asleep', 0, true).label, '睡着了 · 可捉');
  assert.equal(signalOf(null), null);
  assert.equal(signalOf('defend').label, '驻守');
});

test('waiting must be visible, an actor with no order has no receipt, recoloring does not acknowledge twice', () => {
  const body = camp.bodies.bell;
  const actor = { body, m: createMade(body), f: { id: 'companion', side: 'ally' }, bar: { mesh: new THREE.Object3D() } };
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), sounds = [];
  let state = 'follow';
  const mods = [{ id: 'pets', presentation: () => state }];
  const cues = companions([actor], mods, scene, () => new THREE.Sprite(), (notes, pitch) => sounds.push({ notes, pitch }));
  const step = () => {
    actor.m.update({ speed: 0 }, 0.04);
    const { lift, wings } = actor.m.rig;
    const pose = () => [lift, ...wings.map(w => w.joint)].map(node => {
      node.updateMatrix();
      return node.matrix.toArray();
    });
    const base = pose();
    cues.frame(1, 0.04, camera, false);
    assert.deepEqual(pose(), base, state);
    return cues.read()[0];
  };
  cues.set(STYLES.meadow);
  assert.equal(step().label, '跟随');
  step(); assert.equal(sounds.length, 0);
  state = 'wait';
  assert.equal(step().label, '等候');
  assert.ok(scene.children.some(o => o.isSprite && o.visible));
  assert.equal(sounds.length, 1);
  cues.set(STYLES.snow);
  assert.equal(step().label, '等候');
  assert.equal(sounds.length, 1);
  state = 'follow';
  assert.equal(step().label, '跟随');
  assert.equal(sounds.length, 2);
  assert.equal(sounds[1].pitch, STYLES.snow.pitch);
  for (state of ['asleep', 'alert', 'dazed']) step();
  state = null;
  assert.equal(step().label, null);
  assert.ok(!scene.children.some(o => o.visible));
  cues.set(null);
  assert.ok(actor.m.rig.wings.every(w => w.joint.children[0].visible));
  assert.equal(companions([actor], [], scene), null);
});

test('the two control traces bind to the dressed work and a lost wait cue fails only the selected experience', () => {
  const source = read('docs/data/acceptance/retry/again.glf.json').game;
  const original = structuredClone(source);
  source.camp.presentation = art;
  const expected = digest(source);
  assert.equal(original.camp.presentation, undefined);
  function check(trace, selected) {
    const events = trace.appearance;
    assert.equal(trace.fingerprint, expected);
    const id = trace.first.team[0].id;
    assert.ok(events.some(a => a.id === id && a.state === 'awake'));
    assert.ok(events.some(a => a.id === id && a.state === 'dazed' && /捉 [1-4]秒/.test(a.label)));
    if (selected.includes('waitHere')) {
      const waits = events.filter(a => a.id === 'ally:' + id && a.state === 'wait' && a.label === '等候');
      assert.deepEqual(new Set(waits.map(a => a.style)), new Set(['meadow', 'snow']), '等候提示丢失');
      assert.ok(trace.drift < 0.05 && trace.separation > 3);
      assert.equal(events.at(-1).state, 'follow');
    }
    for (const key of ['team', 'gold', 'equip', 'tea', 'opened']) assert.deepEqual(trace.worn[key], trace.reopened[key]);
  }
  for (const device of ['desktop', 'touch']) {
    const trace = read('docs/data/art/' + device + '.json');
    check(trace, ['capture', 'waitHere']);
    const missing = structuredClone(trace);
    missing.appearance.findLast(a => a.state === 'wait').label = '';
    assert.throws(() => check(missing, ['capture', 'waitHere']), /等候提示丢失/);
    check(missing, ['capture']);
  }
});
