import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import { ART_SETS, artSet } from '../src/act/art-set.js';
import { DRAWINGS } from '../src/act/direction.js';
import { createAudio } from '../src/act/audio.js';
import { createEffects } from '../src/act/cue-effects.js';
import { LOOKS, weaponLook } from '../src/act/looks.js';
import { createMade } from '../src/act/made.js';
import { loadLibrary } from '../src/act/clips.js';
import { createFigure } from '../src/act/figure.js';
import { dressFigure } from '../src/act/gear.js';
import { actorWardrobe, dressPart, ornament } from '../src/act/finery.js';
import { suiteGaps } from '../scripts/scene-review.mjs';
import { photos } from '../scripts/drawing-gallery.js';
import { digest } from '../scripts/review-receipt.mjs';
import { rehearsals } from '../scripts/scene-study.mjs';

const read=name=>JSON.parse(fs.readFileSync(new URL('../'+name,import.meta.url),'utf8'));
const ids=DRAWINGS.slice(1).map(s=>s.id);

test('sets cover all non-default drawings, and use different geometry at each mount',()=>{
  assert.deepEqual(Object.keys(ART_SETS),ids);
  for(const id of ['plain','original','other','constructor']) assert.equal(artSet(id),null);
  for(const role of ['fly','roll','scuttle','quad','biped','wing']){
    const vertices=ids.map(id=>ornament(id,role).attributes.position.array);
    assert.equal(new Set(vertices.map(a=>digest([...a]))).size,ids.length);
    assert.ok(vertices.every(a=>a.every(Number.isFinite)&&a.length<12000));
  }
});

test('same wings stay on their joints, a pinned look survives changes, whitebox leaves the original intact',()=>{
  const camp=read('docs/data/acceptance/retry/again.glf.json').game.camp;
  const body=camp.bodies.bell;
  const actor={body,f:{id:'not-a-fixture',side:'ally'},m:createMade(body)};
  const wing=actor.m.rig.wings[0].joint,original=wing.children[0];
  const wardrobe=actorWardrobe([actor]);
  const names=()=>{const a=[];actor.m.root.traverseVisible(o=>{if(o.name.startsWith('crest-'))a.push(o.name);});return a;};
  wardrobe.set('ink');assert.equal(wardrobe.count,1);
  assert.equal(names().length,3);assert.ok(wing.getObjectByName('crest-ink/wing'));
  const common=wing.getObjectByName('crest-ink/wing').geometry;
  wardrobe.set('retro','valley');
  assert.equal(wing.getObjectByName('crest-ink/wing').geometry,common);
  wardrobe.set('retro');assert.ok(wing.getObjectByName('crest-retro/wing'));
  wardrobe.set(null);assert.equal(wardrobe.count,0);assert.deepEqual(names(),[]);
  assert.equal(wing.children[0],original);
  for(let i=0;i<18;i++)wardrobe.set('ink');
  assert.equal(names().length,3);
  assert.equal(wing.getObjectByName('crest-ink/wing').geometry,common);
});

test('the authored grip, tip, recolour, holster and sheathed model survive switching and unequipping',()=>{
  const lib=loadLibrary(read('src/act/anim/ual.json'));
  const {rig}=createFigure(lib,{weapon:'blade'});
  const gear=dressFigure(rig);
  for(const [id,base] of Object.entries(LOOKS)) {
    const look={id,...base};
    for(const drawing of ids){
      if(id==='blade' && ['pixel','retro'].includes(drawing))continue;
      const a=dressPart(drawing,look);assert.ok(a);a.computeBoundingBox();
      if(['spear','cutlass','blade'].includes(id)) {
        const y=Math.max(...look.parts.map(p=>p.at[1]+p.size[1]/2));
        assert.ok(Math.abs(a.boundingBox.max.y-y)<.0001);
      }
      const custom=structuredClone(look);custom.parts[0].color='#00ff44';
      assert.equal(dressPart(drawing,custom),null);
      assert.equal(dressPart(drawing,{...look,socket:'locked'}),null);
    }
  }
  const spear=weaponLook('spear');
  gear.wear({weapon:spear}); const edge=rig.edge;
  for(const id of ids){
    gear.wear({weapon:spear},id);
    assert.equal(rig.grip2,spear.grip2);
    assert.equal(rig.edge,edge);
    assert.equal(rig.inHand.children[0].userData.finish,id);
    assert.equal(rig.onBack.children[0].userData.finish,id);
  }
  gear.wear({weapon:weaponLook('pistol')},'ink');
  assert.equal(rig.onHip.children[0].userData.finish,'ink');
  assert.equal(rig.onBack.children.length,0);
  gear.wear({});assert.equal(rig.inHand.children.length+rig.onHip.children.length,0);
});

test('four impacts share one bounded draw but emit different triangles. Reduced cues remain visible',()=>{
  for(const reduced of [true,false]){
    const sets=new Set();
    for(const id of ids){
      const scene=new T.Scene(),camera=new T.PerspectiveCamera();
      const fx=createEffects(scene,reduced,()=> 'valley',()=>id);
      const trace={rendered:[]};
      fx.start({seq:0,at:[0,0,-5],subject:'hero'},'sparks',false);
      fx.frame(camera,.05,trace,0);
      assert.equal(scene.children.length,1);
      const mesh=scene.children[0];mesh.onAfterRender();
      assert.equal(trace.rendered[0].motif,artSet(id).strike);
      const g=mesh.geometry;
      assert.ok(g.drawRange.count>0 && g.drawRange.count<=g.attributes.position.count);
      sets.add(digest([...g.attributes.position.array.slice(0,3*g.drawRange.count)]));
    }
    assert.equal(sets.size,ids.length);
  }
});

test('audio follows the active set on one effects bus and never synthesises while muted',()=>{
  const log=[];
  const param=()=>({setValueAtTime(n){log.push(n);},exponentialRampToValueAtTime(n){log.push(n);},setTargetAtTime(){}});
  const node=()=>({gain:param(),Q:{},frequency:param(),connect(){},start(){log.push(this.type||'noise');},stop(){}});
  const previous=globalThis.AudioContext;
  globalThis.AudioContext=class {
    state='running';currentTime=0;sampleRate=1000;
    createGain=node;createBufferSource=node;createOscillator=node;createBiquadFilter=node;createDynamicsCompressor=node;
    createBuffer(){return {getChannelData:()=>new Float32Array(this.sampleRate)};}
    close(){}
  };
  let current;
  const player=createAudio({drawing:()=>current});
  try {
    player.unlock();
    const tracks=new Set();
    for(current of [...ids,'original']){
      log.length=0;
      player.sfx('swing');player.sfx('hit');player.sfx('companion',{notes:[440,660]});
      assert.equal(player.accent([523,659,784]),true);
      tracks.add(JSON.stringify(log));
      assert.equal(player.toggleMute(),true);
      log.length=0;player.sfx('hit');assert.equal(player.accent([220]),false);assert.deepEqual(log,[]);
      player.toggleMute();
    }
    assert.equal(tracks.size,ids.length+1);
  } finally {player.stop();if(previous)globalThis.AudioContext=previous;else delete globalThis.AudioContext;}
});

test('real three-scene runs cannot be replaced by the earlier stills or the wrong wardrobe and sound',async()=>{
  const report=read('docs/data/suite/report.json');
  assert.deepEqual(suiteGaps(report),[]);
  assert.ok(suiteGaps(read('docs/data/pixels/report.json')).length);
  const imageSet=new Set();
  for(const name of photos()){
    const file=fs.readFileSync(new URL('../docs/data/suite/'+name,import.meta.url));
    assert.ok(file.length>10000);
    imageSet.add(digest(file.toString('base64')));
  }
  assert.equal(imageSet.size,photos().length);
  const works=await rehearsals();
  for(const run of report.checks)assert.equal(run.work,digest(works[run.scene]));
  for(const change of [
    r=>r.checks.splice(0,1),
    r=>r.checks[2].instrument='original',
    r=>r.samples.find(s=>s.id==='original').weaponArt='ink',
    r=>r.samples.find(s=>s.id==='cel'&&s.low).adorned=0,
    r=>r.checks[0].drawing.weaponArt='original',
    r=>r.checks[1].drawing.adorned=0,
    r=>r.checks.find(x=>x.plate).plate.swaps.pop(),
    r=>r.checks.filter(x=>x.plate).forEach(x=>x.plate.image=x.plate.swaps[1].image='a'.repeat(64)),
    r=>r.checks.find(x=>x.scene==='motion').rendered.forEach(x=>x.motif=null),
    r=>r.controls.runs.find(x=>x.id==='ink').poses.forEach(p=>p.glove=false),
    r=>r.switches.pop()
  ]){
    const copy=structuredClone(report);change(copy);assert.ok(suiteGaps(copy).length);
  }
});
