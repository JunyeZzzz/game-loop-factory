import test from 'node:test';
import assert from 'node:assert/strict';
import { CUES, SCENES, shotResult } from '../src/act/cues.js';
import fs from 'node:fs';
import { sceneGaps, startupGaps } from '../scripts/scene-review.mjs';
import { readPlan } from '../scripts/plan.mjs';
import { qualification } from '../scripts/plan-review.mjs';

function example(scene, keys = SCENES[scene].sequence) {
  const spec = { work: 'a'.repeat(64), runtime: 'b'.repeat(64), scene };
  const events = keys.map((key, i) => ({ key, subject: 'one', frame: key === 'strike' ? i - 1 : i,
    target: ['fire', 'strike'].includes(key) ? 'foe' : null }));
  const rendered = events.map(({ key, ...e }, seq) => ({ ...e, seq, fx: CUES[key].fx, sound: false }));
  return [spec, { ...spec, events, rendered, outcome: 'held', next: 'reopen', muted: true }];
}
for (const scene of Object.keys(SCENES)) test('one actor and version, actual response and a next step: ' + scene, () => {
  const [spec, run] = example(scene);
  assert.deepEqual(sceneGaps(spec, run), []);
  const check = change => assert.ok(sceneGaps(spec, { ...run, ...change }).length);
  check({ runtime: 'c'.repeat(64) });
  check({ work: 'd'.repeat(64) });
  check({ next: '' });
  check({ rendered: run.rendered.slice(1) });
  check({ rendered: run.rendered.concat(run.rendered[0]) });
  for (const corruption of [{ sound: true }, { frame: 2 }, { target: 'else' }, { fx: 'fake' }]) {
    check({ rendered: [{ ...run.rendered[0], ...corruption }, ...run.rendered.slice(1)] });
  }
  run.events[0].subject = run.rendered[0].subject = 'other';
  check({});
});
test('deliberate simplification can be scoped only by an external request', () => {
  const [spec, run] = example('companion', ['discover', 'join', 'wait', 'recall']);
  const omit = [{ key: 'daze', by: 'user', request: '这只在睡觉，可以直接捉' }];
  assert.ok(sceneGaps(spec, { ...run, omit }).length);
  assert.deepEqual(sceneGaps({ ...spec, omit }, run), []);
  omit[0].by = 'generator';
  assert.ok(sceneGaps({ ...spec, omit }, run).length);
});
test('a paid build or a tracer alone cannot prove a damaging shot or a win', () => {
  const [spec, run] = example('defense');
  assert.ok(sceneGaps(spec, { ...run, outcome: 'lost' }).length);
  run.rendered[1].target = run.events[1].target = 'someone else';
  assert.ok(sceneGaps(spec, run).length);
  const shot = { by: 'post', to: 'runner', type: 'shot', res: 'hit' };
  const hit = { ...shot, type: 'hit', dmg: 3 };
  assert.equal(shotResult(shot, [hit]), 'strike');
  for (const change of [{ by: 'hero' }, { to: 'pet' }, { dmg: 0 }]) assert.equal(shotResult(shot, [{ ...hit, ...change }]), null);
  assert.equal(shotResult({ ...shot, res: 'block' }, [hit]), 'deflect');
  assert.equal(shotResult({ ...shot, res: 'dodge' }, [hit]), null);
});
test('presentation evidence never signs off gameplay or silently disappears from the plan', () => {
  const p = readPlan();
  assert.equal(p.factory.scenes, 'SU.41');
  const item = p.items.find(i => i.id === p.factory.scenes);
  const original = qualification(p).reviews.map(r => r.gaps);
  item.status = 'done';
  item.factory.proof = 'docs/data/art/valley/desktop.json';
  const result = qualification(p);
  assert.ok(result.blocked.has(item.id));
  assert.deepEqual(result.reviews.map(r => r.gaps), original);
});
test('generation and edits cannot silently drop the presentation rehearsal', () => {
  const p = readPlan();
  const scenes = p.items.find(it => it.id === p.factory.scenes);
  const edits = p.items.find(it => it.id === scenes.factory.followUp);
  assert.ok(edits.deps.includes(scenes.id));
  edits.deps = edits.deps.filter(id => id !== scenes.id);
  assert.ok(qualification(p).blocked.has(scenes.id));
});

test('the new interaction check keeps its own revision and cannot borrow the earlier scenes', () => {
  const plan = readPlan();
  const item = plan.items.find(it => it.id === plan.factory.craft);
  assert.equal(item.id, 'SU.42');
  assert.ok(!qualification(plan).blocked.has(item.id));
  Object.assign(item.factory, { proof: 'docs/data/scenes/scenes.json',
    revision: plan.items.find(it => it.id === plan.factory.scenes).factory.revision });
  assert.ok(qualification(plan).blocked.has(item.id));
});

test('a flower comparison cannot stand in for whole-game editions or approve play', () => {
  const plan = readPlan(), row = plan.items.find(it => it.id === plan.factory.editions);
  assert.equal(row.id, 'SU.44');
  const original = qualification(plan);
  assert.ok(!original.blocked.has(row.id));
  row.factory.proof = 'docs/data/flowers/samples.json';
  const result = qualification(plan);
  assert.ok(result.blocked.has(row.id));
  assert.deepEqual(result.reviews.map(r => r.gaps), original.reviews.map(r => r.gaps));
});

test('a validated theme comparison cannot qualify as a drawing comparison', () => {
  const p = readPlan();
  const drawing = p.items.find(it => it.id === p.factory.drawings);
  assert.equal(drawing.id, 'SU.45');
  assert.ok(!qualification(p).blocked.has(drawing.id));
  const {proof, revision} = p.items.find(it => it.id === p.factory.editions).factory;
  Object.assign(drawing.factory, {proof, revision});
  assert.ok(qualification(p).blocked.has(drawing.id));
});

test('the original pixel demo cannot replace the separate per-style gameplay runs', () => {
  const p = readPlan();
  const row = p.items.find(it => it.id === p.factory.pixels);
  assert.equal(row.id, 'SU.46');
  assert.ok(!qualification(p).blocked.has(row.id));
  const {proof,revision}=p.items.find(it=>it.id===p.factory.drawings).factory;
  Object.assign(row.factory,{proof,revision});
  assert.ok(qualification(p).blocked.has(row.id));
});

test('the four-drawing handoff requires instrument, actor and collection evidence',()=>{
  const p=readPlan();
  const row=p.items.find(it=>it.id===p.factory.suite);
  assert.equal(row.id,'SU.47');
  assert.ok(!qualification(p).blocked.has(row.id));
  const {proof,revision}=p.items.find(it=>it.id===p.factory.pixels).factory;
  Object.assign(row.factory,{proof,revision});
  assert.ok(qualification(p).blocked.has(row.id));
});

test('new style evidence needs an actual whitebox and measured input before and after packaging', () => {
  const plan = readPlan(), row = plan.items.find(it => it.id === plan.factory.startup);
  const report = JSON.parse(fs.readFileSync(new URL('../' + row.factory.proof, import.meta.url)));
  assert.deepEqual(startupGaps(report), []);
  for (const mutate of [
    r => r.controls.runs.shift(),
    r => r.controls.runs.find(run => run.id === 'plain').base.art = 'valley',
    r => r.current.network.latency++,
    r => delete r.current.runs.find(run => run.kind === 'cel').ms.moved,
    r => r.current.runs.find(run => run.kind === 'gallery').ms.ready = 4000,
    r => r.controls.runtime = r.baseline.runtime,
  ]) {
    const copy = structuredClone(report);
    mutate(copy);
    assert.ok(startupGaps(copy).length);
  }
  assert.ok(!qualification(plan).blocked.has(row.id));
  Object.assign(row.factory, { proof: plan.items.find(it => it.id === plan.factory.suite).factory.proof });
  assert.ok(qualification(plan).blocked.has(row.id));
});
