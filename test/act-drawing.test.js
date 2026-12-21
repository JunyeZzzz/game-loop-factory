import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { firstGeneration, firstInstructions } from '../src/act/first.js';
import { FIRST_STARTERS, FIRST_LEVEL } from '../src/act/first-example.js';
import { apply, checkDraft, firstPrompt } from '../src/act/remake.js';
import { workFile, parseWork } from '../platform/src/works.js';
import { directionOf, drawingOf, DRAWINGS } from '../src/act/direction.js';
import { miniature } from '../src/act/drawing.js';
import { partsOf } from '../src/act/artkit.js';
import { buildDrawing } from '../scripts/drawing-pack.mjs';
import { drawingGaps } from '../scripts/scene-review.mjs';
import { digest } from '../scripts/review-receipt.mjs';
import { rehearsals } from '../scripts/scene-study.mjs';

const read = file => readFile(new URL('../'+file,import.meta.url));
test('a drawing is independent of theme, authored controls, simplification and locked equipment after export',async()=>{
  await R.init();
  assert.equal(drawingOf('valley').id,'original');
  assert.ok(firstInstructions().includes('artStyle'));
  const {text,data}=FIRST_STARTERS[0];
  const parts={artStyle:'cel',worldStyle:'valley',feedback:'off',petLook:'coast',flowers:'mixed',journal:'list'};
  const original=await firstGeneration(R,text,{answer:()=>structuredClone({...data,parts})});
  assert.ifError(original.why);
  let {game}=original;
  assert.equal(game.camp.parts.artStyle,'cel');
  assert.ok(firstPrompt(FIRST_LEVEL,game,'只改画风').includes('artStyle'));
  for(const [id,v] of [['artStyle','ink'],['worldStyle','lunar'],['artStyle','pixel'],['worldStyle','plain'],['worldStyle','valley']]) {
    const next=apply(FIRST_LEVEL,game,[{op:'part',id,v}]);
    assert.ifError(next.why);
    const want=structuredClone(game.camp);want.parts[id]=v;
    assert.deepEqual(checkDraft(R,FIRST_LEVEL,next.game),[]);
    const file=workFile({base:FIRST_LEVEL,name:data.title},next.game,'画风');
    assert.ifError(file.why);
    game=parseWork(file.body).game;
    assert.deepEqual(game.camp,want);
    assert.equal(directionOf(game.camp).companion,'coast');
  }
  assert.ok(apply(FIRST_LEVEL,game,[{op:'part',id:'artStyle',v:'lunar'}]).why);
  assert.equal(original.game.camp.parts.artStyle,'cel');
});

test('the alternate kit has real geometry, is reproducible and attaches to the shared skeleton',async()=>{
  const sets=[];
  for(const {id} of DRAWINGS.slice(1)) {
    const bytes=await read('src/act/assets/drawing-'+id+'.glb');
    assert.ok(bytes.length<260000);
    assert.ok((await buildDrawing(id)).equals(bytes));
    const kit=partsOf((await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')).scene);
    assert.ok(kit.broadleaf&&kit.maple);
    if(id!=='pixel')for(const name of ['Head','spine_03','neck_01','upperarm_l','lowerarm_r','thigh_r','calf_l'])assert.ok(kit[name],name);
    sets.push(kit);
  }
  assert.equal(new Set(sets.map(x=>x.broadleaf.geometry.attributes.position.count)).size,3);
  assert.notEqual(sets[0].Head.geometry.attributes.position.count,sets[1].Head.geometry.attributes.position.count);
  assert.ok(!sets[2].Head);
});
test('miniature camera follows view heading and fits its boom to real obstructions',()=>{
  const cam=new T.PerspectiveCamera(62,1,.05,900);
  cam.position.set(0,1.5,-4);cam.lookAt(0,1,0);
  const fov=miniature(cam,[0,0,0],null);
  assert.ok(fov>0&&fov<62);
  assert.ok(miniature(cam,[0,0,0],{sweepBall:()=>6})>fov);
  assert.ok(cam.position.distanceTo(new T.Vector3(0,.87,0))<6);
  assert.ok(cam.getWorldDirection(new T.Vector3()).z>0);
  const at=cam.position.clone();
  assert.equal(miniature(cam,[0,0,0],{sweepBall:()=>1}),false);
  assert.deepEqual(cam.position,at);
});
test('ordinary theme swaps, a reused picture, missing gameplay or a different build cannot prove drawing changes',async()=>{
  const report=JSON.parse(await read('docs/data/drawings/report.json'));
  assert.deepEqual(drawingGaps(report),[]);
  assert.ok(drawingGaps(JSON.parse(await read('docs/data/editions/samples.json'))).length);
  for (const change of [
    r=>r.samples.pop(), r=>r.samples[1].at[0]+=1, r=>r.checks[0].runtime='x', r=>r.checks.pop(),
    r=>r.samples.find(s=>s.id==='pixel'&&s.level==='motion').sprite=false,
    r=>r.switches[0].id='original', r=>r.switches[0].feet[0]+=1,
  ]) {
    const copy=structuredClone(report);change(copy);assert.ok(drawingGaps(copy).length);
  }
  for(const [level,work] of Object.entries(await rehearsals())) {
    const shots=report.samples.filter(r=>r.level===level);
    assert.equal(shots.length,8);
    assert.ok(shots.every(r=>r.work===digest(work)));
    const pictures=new Set();
    for(const {id} of DRAWINGS) {
      const file=await read('docs/data/drawings/'+level+'-'+id+'.jpg');
      assert.ok(file.length>10000);pictures.add(digest(file.toString('base64')));
    }
    assert.equal(pictures.size,4);
  }
});
