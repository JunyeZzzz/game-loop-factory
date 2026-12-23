import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createPerformance, observeActions } from '../src/act/performance.js';
import { createEffects, approachMarks } from '../src/act/cue-effects.js';
import { footing, rehearsals } from '../scripts/scene-study.mjs';
import { digest } from '../scripts/review-receipt.mjs';
import { rehearsalGaps, craftGaps, sceneReport } from '../scripts/scene-review.mjs';

const file = new URL('../docs/data/scenes/scenes.json', import.meta.url);
const read = url => JSON.parse(fs.readFileSync(new URL(url, import.meta.url), 'utf8'));
const actor = () => ({ feet: [0, 0, 0], yaw: 0, grounded: true, T: { height: 1.6 }, mode: 'ground', anim: { speed: 0 } });
function sample(...mods) {
  const ch = actor(), cb = { hero: {}, events: [], foes: [{ id: 'runner', ch: actor() }] };
  const events = [];
  const driver = observeActions({ cb, ch, mods }, (key, who) => events.push([key, who]));
  return { driver, ch, cb, events };
}

test('one swing can miss, a blocked jump is quiet and landing needs a takeoff', () => {
  const { ch, cb, events, driver } = sample();
  ch.anim.fight = { phase: 'active' };
  cb.hero.act = { kind: 'swing', yaw: 0, spec: { range: 1 } };
  cb.events = [{ type: 'hit', by: 'hero', dmg: 0, at: [0, 0, 0] }];
  ch.jumping = true;
  driver.step(); driver.step();
  assert.deepEqual(events, [['swing', 'hero']]);
  ch.mode = 'air'; ch.vel = [0, 4, 0]; ch.grounded = false;
  driver.step(); driver.step();
  ch.jumping = false; ch.grounded = true; ch.mode = 'ground';
  driver.step(); driver.step();
  assert.deepEqual(events.map(e => e[0]), ['swing', 'jump', 'land']);
});

test('committed placement only once, a deflection never counts as a hit and a loss never celebrates', () => {
  const tower = { id: 'south', at: [1, 2, 3] };
  const line = { id: 'line', placements: () => [tower], events: [], lost: true };
  const waves = { id: 'waves', held: true, events: [{ type: 'held' }] };
  const { events, driver, cb } = sample(line, waves);
  driver.buildings(); driver.buildings();
  cb.events = [{type:'shoot',by:'south',at:[1,3.5,3]}];
  driver.step();
  assert.deepEqual(events,[['build','south'],['fire','south']]);
  cb.events = [];
  line.events = [{ type: 'bounced', by: 'south', to: 'runner' }];
  driver.step();
  assert.deepEqual(events, [['build', 'south'], ['fire', 'south'], ['deflect', 'south']]);
  cb.foes[0].obscured = true;
  driver.step();
  assert.equal(events.length, 3);
});

test('a hidden or unrecruited creature gets no discovery or welcome even with stale notices', () => {
  const pets = { id: 'pets', events: [{ type: 'spotted-wild', id: 'runner' }],
    actor: () => null, companions: () => [], presentation: () => null };
  const capture = { id: 'catch', events: [{ type: 'caught', id: 'runner', partner: true }] };
  const { driver, events } = sample(pets, capture);
  driver.step();
  assert.deepEqual(events, []);
});

test('one bounded batch, only actual draws acknowledged and no duplicate response on the next frame', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const effects = createEffects(scene, true);
  const trace = { rendered: [] };
  for (let seq = 0; seq < 60; seq++) effects.start({ seq, at: [0, 0, -5], subject: 'hero' }, 'pulse', false);
  effects.frame(camera, 0.1, trace, 7);
  const [mesh] = scene.children;
  assert.equal(trace.rendered.length, 0);
  assert.ok(mesh.geometry.drawRange.count <= mesh.geometry.attributes.position.count);
  mesh.onAfterRender(); mesh.onAfterRender();
  assert.equal(trace.rendered.length, 48);
  assert.ok(trace.rendered.every(r => r.frame === 7 && !r.sound));
  effects.frame(camera, 1, trace, 8); mesh.onAfterRender();
  assert.equal(trace.rendered.length, 48);
  effects.frame(camera, 1, trace, 9);
  assert.equal(mesh.visible, false);
});

test('rehearsal data is isolated and the actual retry game keeps its own rules', async () => {
  const { companion, motion, defense } = await rehearsals();
  const source = read('../docs/data/acceptance/retry/again.glf.json').game.camp;
  const plain = structuredClone(companion);
  delete plain.presentation;
  assert.deepEqual(plain, source);
  assert.ok(companion.pets && !motion.pets && companion.presentation.cues);
  assert.ok(!defense.grow.next && !defense.progression.includes('next'));
  assert.ok(read('../src/act/levels/snowpost.json').grow.next);
  assert.ok(motion.pieces.filter(p => p.id?.startsWith('pine9')).every(p => p.at[0] < -19));
});

test('full rehearsals match the exported works, terminal states, contrast settings and pinned report', async () => {
  const record = read(file);
  assert.deepEqual(rehearsalGaps(record), []);
  assert.deepEqual(sceneReport(file, digest(record)), []);
  assert.ok(sceneReport(file, '0'.repeat(64)).length);
  for (const [key, work] of Object.entries(await rehearsals())) {
    assert.equal(digest(work), record.scenes[key].work);
  }
  for (const corrupt of [
    r => { delete r.defense.touch; },
    r => { r.motion.desktop.observations.after = r.motion.desktop.observations.before; },
    r => { r.motion.touch.observations.missed = false; },
    r => { r.motion.desktop.rendered.forEach(e => { e.sound = false; }); },
    r => { r.companion.touch.reduced = false; },
    r => { r.companion.desktop.observations.stayed[2] += 1; },
    r => { r.companion.touch.observations.recalled = 100; },
    r => { r.companion.desktop.observations.point = [900, 400]; },
    r => { r.defense.touch.observations.lost = true; },
    r => { r.defense.desktop.observations.wave = 1; },
  ]) {
    const copy = structuredClone(record);
    corrupt(copy.scenes);
    assert.ok(rehearsalGaps(copy).length);
  }
});

test('with cues off the recorded valley work retains actions, training, equipment and reopened progress', () => {
  const earlier = read('../docs/data/art/valley/desktop.json');
  for (const version of ['scenes', 'craft']) {
    const current = read('../docs/data/' + version + '/valley-off.json');
    for (const key of ['fingerprint', 'appearance', 'firstHits', 'secondHits', 'before', 'after', 'recalled', 'reopened']) {
      assert.ok(Object.hasOwn(current, key));
      assert.deepEqual(current[key], earlier[key], version + ' ' + key);
    }
  }
});

test('the revised trial needs consecutive blade samples, a rotatable model and a paid level on both screens', async () => {
  const record = read('../docs/data/craft/scenes.json');
  assert.deepEqual(craftGaps(record), []);
  for (const [key, work] of Object.entries(await rehearsals())) assert.equal(digest(work), record.scenes[key].work);
  assert.ok(craftGaps(read(file)).length);
  for (const device of ['desktop', 'touch']) {
    const cuts = structuredClone(record);
    for (const r of cuts.scenes.motion[device].rendered) if (r.fx === 'arc') r.bladeSamples = 1;
    assert.ok(craftGaps(cuts).some(g => g.includes('剑刃')));
    for (const corrupt of [g => { g.side = g.front; }, g => { g.paid = 0; }, g => { g.after = g.before; }]) {
      const copy = structuredClone(record);
      corrupt(copy.scenes.companion[device].observations.gallery);
      assert.ok(craftGaps(copy).some(g => g.includes('图鉴')));
    }
  }
});

test('SU.42 archive: moving swings faced the centre ray on both sides of a camera turn', () => {
  const { runtime, swings } = read('../docs/data/craft/steering.json');
  assert.equal(runtime, read('../docs/data/craft/scenes.json').runtime);
  assert.equal(swings.length, 2);
  const [a, b] = swings;
  assert.ok(b.when > a.when && Math.abs(b.ray - a.ray) > 0.25);
  assert.ok(Math.hypot(b.at[0] - a.at[0], b.at[2] - a.at[2]) > 0.3);
  assert.ok(swings.every(s => s.strafe && Math.abs(s.facing - s.ray) < 0.03));
});

test('a welcome on the same draw as a strike retains the real weapon for that draw only', () => {
  const ch = actor(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const act = { kind:'swing', spec:{} };
  const cb = {hero:{act},events:[],foes:[]};
  const unit = { ch: actor() };
  const context = {ch,cb,mods:[
    {id:'pets', events:[], actor:()=>unit, companions:()=>[]},
    {id:'catch', events:[{type:'caught',id:'pet',partner:true}]},
  ]};
  const view = { scene, presentation:{ id:'valley' } };
  const cues = createPerformance(context, {audio:{accent:()=>false},view,reduced:true,audit:true});
  const rig = {root:new THREE.Group(),inHand:new THREE.Group(),edge:[[0,.12,0],[0,1.02,0]]};
  rig.root.add(rig.inHand);
  assert.equal(cues.welcome(unit),unit);
  ch.anim.fight={phase:'windup'};
  cues.draw(.05,camera,rig,false,null,false);
  ch.anim.fight.phase='active';rig.inHand.rotation.x=.55;
  cues.step();
  const portrait = cues.welcome(unit);
  assert.equal(portrait,null);
  rig.root.visible=!portrait;
  cues.draw(.05,camera,rig,false,portrait,false);
  for (const o of scene.children) o.onAfterRender();
  assert.equal(cues.welcome(unit),unit);
  assert.equal(cues.trace.rendered.find(x=>x.fx==='arc').bladeSamples,2);
  assert.equal(cues.trace.rendered.length,2);
  assert.equal(cb.hero.act,act);
});

test('unconfigured combat reaches the screen on the whitebox and both original tower maps', async () => {
  const trace = id => read('../docs/data/craft/impact/' + id + '.json');
  const plain = trace('plain'), old = trace('before'), quiet = trace('off');
  const maps = { footing: footing(), companion: (await rehearsals()).companion };
  for (const id of ['oasis', 'snowpost']) maps[id] = read('../src/act/levels/' + id + '.json');
  for (const id of ['footing', 'oasis', 'snowpost']) {
    assert.equal(maps[id].presentation?.cues, undefined);
    assert.equal(maps[id].parts?.feedback, undefined);
  }
  assert.notEqual(old.runtime, plain.runtime);
  assert.equal(quiet.runtime, plain.runtime);
  assert.equal(quiet.params.cues, 'off');
  for (const r of [old, quiet]) {
    assert.equal(r.level, plain.level);
    assert.deepEqual(r.facts, plain.facts);
    assert.deepEqual(r.rendered, []);
  }
  for (const id of ['plain', 'ink', 'reduced', 'oasis', 'snowpost', 'companion']) {
    const r = trace(id);
    assert.equal(r.runtime, plain.runtime);
    assert.equal(r.params.cues, undefined);
    assert.equal(r.level, digest(maps[r.params.level]));
    assert.equal(r.reduced, id === 'reduced');
    assert.deepEqual(r.facts.map(e => e.type), ['swing', 'swing', 'hit']);
    const hit = r.facts.at(-1);
    const sparks = r.rendered.filter(e => e.fx === 'sparks');
    assert.deepEqual(sparks.map(e => e.target), [hit.target]);
    assert.ok(hit.freeze > 0 && hit.damage > 0);
    const { body, contact } = sparks[0];
    const [x, , z] = body.feet;
    assert.ok(Math.abs(Math.hypot(contact[0] - x, contact[2] - z) - body.radius) < 1e-5);
    const arcs = r.rendered.filter(e => e.fx === 'arc');
    if (id === 'snowpost') {
      assert.equal(arcs.length, 0);
      assert.equal(body.radius, maps.snowpost.bodies.snowball.collider.radius * maps.snowpost.foeKinds.snowball.growMax);
    } else {
      assert.equal(arcs.length, 2);
      assert.ok(arcs[0].frame < sparks[0].frame && arcs[1].bladeSamples >= 2);
    }
  }
});

test('announced routes reuse one overhead mesh, clear on wave start and switch on the next announcement', () => {
  const scene = new THREE.Scene();
  const lanes = [{ id: 'a', path: [[15, 0]] }, { id: 'b', path: [[0, 15]] }];
  const show = approachMarks(scene, { line: { showApproach: true, lanes, guard: { at: [0, 0] } }, groundAt: () => 0 }, true);
  const [mesh] = scene.children;
  const vertices = () => [...mesh.geometry.index.array.slice(0, mesh.geometry.drawRange.count)];
  show(.1, true, new Set(['a']));
  const a = vertices();
  assert.ok(mesh.visible && a.length);
  show(.1, true, null);
  assert.ok(!mesh.visible);
  show(.1, true, new Set(['b']));
  const b = vertices();
  assert.ok(mesh.visible && b.length && !b.some(i => a.includes(i)));
  show(.1, true, new Set(['a', 'b']));
  assert.equal(scene.children.length, 1);
  assert.deepEqual(vertices(), [...a, ...b]);
});
