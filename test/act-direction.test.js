import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import * as T from 'three';
import { makeScene, run } from '../src/act/sim.js';
import { bladeEnds, bladeTrack, contactPoint } from '../src/act/blade-track.js';
import { LOOKS } from '../src/act/looks.js';
import { DIRECTION, directionOf } from '../src/act/direction.js';
import { FIRST_LEVEL, FIRST_STARTERS } from '../src/act/first-example.js';
import { firstGeneration, firstInstructions } from '../src/act/first.js';
import { firstMap } from '../src/act/first-layout.js';
import { apply, firstPrompt, checkDraft } from '../src/act/remake.js';
import { workFile, parseWork } from '../platform/src/works.js';

await R.init();
function arena(foes = []) {
  return makeScene(R, { name: 'range', spawn: [0, 0, 0],
    pieces: [{ kind: 'box', at: [0, -1, 0], size: [80, 1, 80] }, ...foes] }, { combat: true });
}
function combo(sc, move, opts = {}) {
  let prev;
  const blows = [];
  run(sc, 1.42, t => {
    const a = sc.cb.hero.act;
    if (a?.kind === 'swing' && a !== prev) { prev = a; blows.push(a); }
    return { view: 'shoulder', move, camYaw: 0, centerYaw: t < 0.35 ? 0 : t < 0.69 ? 0.78 : -0.62,
      attack: [0.05, 0.4, 0.75].some(start => t >= start && t < start + 0.05), ...opts };
  });
  return blows;
}
test('grounded cuts plant the feet against eight movement directions and re-aim each combo link', () => {
  for (let i = 0; i < 8; i++) {
    const sc = arena(), v = [Math.sin(i * Math.PI / 4), Math.cos(i * Math.PI / 4)];
    const swings = combo(sc, v);
    assert.deepEqual(swings.map(a => a.step), [0, 1, 2]);
    assert.deepEqual(swings.map(a => a.yaw), [0, 0.78, -0.62]);
    assert.ok(swings.every(a => a.planted && !a.strafe));
    // Only the first three ticks, before the button press, can move the hero.
    assert.ok(Math.hypot(sc.ch.feet[0], sc.ch.feet[2]) < 0.1);
  }
});
test('explicit locks, charged attacks and original movement-directed melee retain their own controls', () => {
  const locked = arena([{ kind: 'foe', type: 'dummy', at: [1.3, 0, 2], yaw: 0, id: 'side' }]);
  const first = combo(locked, [0, 0], { lock: true, centerYaw: -1 })[0];
  assert.equal(first.target.id, 'side');
  assert.ok(first.yaw > 0);
  const free = combo(arena(), [1, 0], { view: null });
  assert.equal(free[0].yaw, Math.PI / 2);
  const heavy = combo(arena(), [0, -1], { attack: true });
  assert.equal(heavy.length, 1);
  const sc = arena();
  let release;
  run(sc, 1.55, t => {
    if (sc.cb.hero.act?.heavy) release = sc.cb.hero.act;
    return { view: 'shoulder', move: [-1, 0], camYaw: t < 0.58 ? 0 : 0.41, attack: t < 0.8 };
  });
  assert.equal(release.yaw, 0.41);
});
test('sampled ribbon follows the actual transformed grip and tip, including weapon swaps and occlusion', () => {
  const root = new T.Group(), inHand = new T.Group();
  root.add(inHand); root.position.set(2, 3, 4); root.rotation.y = 0.63;
  inHand.position.set(2, 1, -1); inHand.scale.setScalar(1.5);
  const rig = { root, inHand, edge: bladeEnds(LOOKS.blade.parts) }, swing = { kind: 'swing', spec: {} };
  const sample = bladeTrack(false);
  assert.deepEqual(sample(rig, swing, 'windup', 0.016).samples[0].tip, inHand.localToWorld(new T.Vector3(0, 1.02, 0)).toArray());
  for (let i = 0; i < 25; i++) {
    inHand.rotation.z += 0.07;
    const { samples, speed } = sample(rig, swing, 'active', 0.016);
    assert.ok(samples.length <= 14 && speed > 0);
    assert.deepEqual(samples.at(-1).root, inHand.localToWorld(new T.Vector3(...rig.edge[0])).toArray());
    assert.deepEqual(samples.at(-1).tip, inHand.localToWorld(new T.Vector3(...rig.edge[1])).toArray());
  }
  rig.edge = bladeEnds(LOOKS.spear.parts);
  const pole = sample(rig, swing, 'active', 0.016);
  assert.equal(pole.samples.length, 1);
  assert.ok(Math.abs(rig.edge[1][1] - 2.2) < 1e-6);
  inHand.visible = false;
  assert.equal(sample(rig, swing, 'active', 0.016), null);
  inHand.visible = true;
  assert.equal(sample(rig, { ...swing, spec: { shot: true } }, 'active', 0.016), null);
  assert.deepEqual(contactPoint({ root: [0,1,0], tip: [0,1,1] }, [0,0,1.7], 0.3, 2, [0,0,0]), [0,1,1.4]);
});

test('first drafts, a sequence of independent edits and file round trips keep the same choices', async () => {
  for (const { data, text } of [FIRST_STARTERS[0], FIRST_STARTERS[1], FIRST_STARTERS[3]]) {
    const parts = { worldStyle: 'valley', facing: 'movement', feedback: 'on', journal: 'gallery', petLook: 'valley' };
    const result = await firstGeneration(R, text, { answer: async () => structuredClone({ ...data, parts }) });
    assert.ifError(result.why);
    let { game } = result;
    const initial = structuredClone(game);
    for (const row of DIRECTION) {
      assert.ok(firstInstructions().includes(row.id));
      assert.ok(firstPrompt(FIRST_LEVEL, game, '只关演出').includes(row.id));
    }
    for (const [id, v] of [['worldStyle', 'plain'], ['feedback', 'off'], ['journal', 'list'], ['facing', 'camera'], ['worldStyle', 'valley']]) {
      const edited = apply(FIRST_LEVEL, game, [{ op: 'part', id, v }]);
      assert.ifError(edited.why);
      assert.deepEqual(edited.game.camp.pieces, initial.camp.pieces);
      assert.deepEqual(edited.game.camp.pets, initial.camp.pets);
      assert.deepEqual(edited.game.camp.line, initial.camp.line);
      assert.equal(edited.game.camp.parts.petLook, 'valley');
      assert.deepEqual(checkDraft(R, FIRST_LEVEL, edited.game), []);
      const file = workFile({ base: FIRST_LEVEL, name: data.title }, edited.game, 'test');
      assert.ifError(file.why);
      game = parseWork(file.body).game;
      assert.deepEqual(directionOf(game.camp), directionOf(edited.game.camp));
    }
    assert.deepEqual(directionOf(game.camp), { style: 'valley', cues: false, camera: true, gallery: false, companion: 'valley' });
    assert.deepEqual(result.game, initial);
    assert.ok(apply(FIRST_LEVEL, game, [{ op: 'part', id: 'feedback', v: 'bad' }]).why);
  }
});
test('existing palettes, locked companion looks and first person survive local changes', () => {
  const legacy = { presentation: { style: 'snow', companion: 'meadow', cues: true }, parts: { view: 'first', feedback: 'off' } };
  assert.deepEqual(directionOf(legacy), { style: 'snow', companion: 'meadow', cues: false, camera: false, gallery: true });
  assert.throws(() => firstMap({ ...FIRST_STARTERS[0].data, parts: { journal: 'bad' } }), /journal/);
  assert.throws(() => firstMap({ ...FIRST_STARTERS[0].data, parts: { menuHTML: 'free' } }), /menuHTML/);
});

test('fresh games receive presentation defaults, old drafts reproduce exactly, explicit choices win', async () => {
  const { text, data } = FIRST_STARTERS[1];
  const answer = () => structuredClone(data);
  const fresh = await firstGeneration(R, text, { answer });
  const replay = await firstGeneration(R, text, { answer, presentationDefaults: null });
  const explicit = await firstGeneration(R, text, { answer: () => ({ ...answer(), parts: { worldStyle: 'plain', feedback: 'off' } }) });
  for (const r of [fresh, replay, explicit]) assert.ifError(r.why);
  assert.deepEqual(fresh.game.camp.parts, { worldStyle: 'valley', feedback: 'on' });
  assert.deepEqual(explicit.game.camp.parts, { worldStyle: 'plain', feedback: 'off' });
  assert.equal(Object.hasOwn(replay.game.camp, 'parts'), false);
  for (const r of [fresh, explicit]) {
    const { parts, ...rest } = r.game.camp;
    assert.deepEqual(rest, replay.game.camp);
  }
});
