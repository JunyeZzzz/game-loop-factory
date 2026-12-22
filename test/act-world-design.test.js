// The wishes live outside the generated work. A title, provenance field or
// designer's claim is never a substitute for a route, state or player action.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { designWorld } from '../src/act/world-design.js';
import { compareWorlds, reviewWorld } from '../src/act/world-review.js';
import { makeFirst, firstGeneration } from '../src/act/first.js';
import { defenceDrafts } from '../scripts/defence-drafts.mjs';
import { fromWish } from '../scripts/world-drafts.mjs';
import { workFile, parseWork } from '../platform/src/works.js';
import { apply, checkBuild } from '../src/act/remake.js';
import { withParts, playSwitches, playSaveSlot } from '../src/act/parts.js';
import { makeScene, run } from '../src/act/sim.js';
import { fieldVisit, meet, retryEncounter } from '../src/act/first-journey.js';
import { proveNights } from '../src/act/hold.js';

await R.init();
const read = file => JSON.parse(fs.readFileSync(new URL('../docs/data/'+file, import.meta.url)));
const dusk = read('worlds/dusk.json'), sea = read('worlds/breakwater.json');
const old = read('acceptance/retry/field/companion.glf.json').game.camp;
const camp = designWorld(dusk.input).camp, light = designWorld(sea.input).camp;
const check = (s,brief,opts={}) => reviewWorld(s,brief.input,{expect:brief.expect,...opts});
const gameOf = camp => ({camp,dungeons:{}});
const edit = (game,...ops) => {
  const r = apply(game.camp.name,game,ops);
  assert.ifError(r.why);
  assert.deepEqual(checkBuild(game.camp.name,r.game),[]);
  const saved=workFile({name:'重开复核',base:game.camp.name},r.game,'check');
  assert.ifError(saved.why);
  const copy=parseWork(saved.body);
  assert.ifError(copy.why);
  assert.deepEqual(copy.game,r.game);
  return copy.game;
};
const part = (id,v) => ({op:'part',id,v});
const toggle = (g,id,v) => edit(g,...playSwitches(g.camp).find(p=>p.id===id).parts.map(k=>part(k,v)));

test('two independent wishes use the same offline first draft, editor format and independent checks',async()=>{
  for(const [brief,level] of [[dusk,camp],[sea,light]]) {
    const {game,report} = await fromWish(brief);
    assert.equal(report.calls,0);
    assert.equal(report.origin,'planned');
    assert.equal(report.checks,'basic');
    assert.deepEqual(game.camp,level);
    assert.deepEqual(check(game.camp,brief,{source:old}).issues,[]);
    const renamed=designWorld({...brief.input,title:'换一个标题'}).camp;
    assert.deepEqual(renamed.pieces,level.pieces);
    assert.deepEqual(renamed.line,level.line);
  }
  assert.deepEqual(camp.parts.artStyle,light.parts.artStyle);
  assert.equal(compareWorlds(camp,light).status,'distinct');
  const fromReply=await firstGeneration(R,sea.wish,{answer:async()=>structuredClone(sea.input),rounds:0});
  assert.ifError(fromReply.why);
  assert.deepEqual(fromReply.game.camp.pieces,light.pieces);
  const bad={...sea.input,world:{...sea.input.world,habitats:5}};
  const r=await makeFirst(R,{plan:bad,text:'冲突的选择',fetchImpl:()=>assert.fail('went online')});
  assert.match(r.why,/habitats/);
  assert.equal(r.calls,0);
});

test('historical defence addition is a valid edit, insufficient evidence of a new map',async()=>{
  const [search,built]=await defenceDrafts();
  const before=search.game.camp, after=built.game.camp;
  assert.equal(compareWorlds(old,after).status,'review');
  assert.equal(compareWorlds(before,after,{mode:'append',reason:'在原野加塔防'}).status,'retained');
  assert.equal(compareWorlds(after,camp).status,'distinct');
});

test('copy vs reuse, missed actions, hidden guard, drowned path, lost reward and fake pincer',()=>{
  const copy=structuredClone(old);
  copy.title='全新的陌生世界';
  copy.worldPlan=camp.worldPlan;
  copy.pieces.find(p=>p.pet).at[0]+=3;
  copy.parts={...copy.parts,artStyle:'retro'};
  assert.equal(compareWorlds(old,copy).status,'review');
  assert.equal(compareWorlds(old,copy,{mode:'reuse'}).status,'review');
  assert.equal(compareWorlds(old,copy,{mode:'reuse',reason:'保留原图，挪一个栖息地'}).status,'retained');
  assert.match(check(copy,dusk,{source:old}).issues.join(),/近似/);
  const reject=(brief,mutate,reason)=>{
    const s=structuredClone(brief===sea?light:camp);
    mutate(s);
    assert.match(check(s,brief).issues.join(),reason);
  };
  reject(dusk,s=>{s.spawnYaw=180;},/开场/);
  reject(dusk,s=>{s.pieces.find(p=>p.pet).resting=true;},/清醒/);
  reject(dusk,s=>{s.pieces.find(p=>p.kind==='chest').drops=[];},/奖励/);
  reject(dusk,s=>{delete s.waves.watch;},/黄昏/);
  reject(sea,s=>{s.line.guard.parts=camp.line.guard.parts;},/高处灯标/);
  reject(dusk,s=>{s.pieces.find(p=>p.kind==='water').at[1]+=3;},/过河/);
  reject(sea,s=>{s.start.gold=65;},/预算/);
  reject(sea,s=>{s.waves.table.at(-1).from.pop();},/夹击/);
  reject(sea,s=>s.pieces.push({kind:'water',at:[10,-1,-1],size:[7,3,9],id:'flood'}),/进攻路线受阻/);
  const shifted=structuredClone(camp);
  shifted.pieces.find(p=>p.pet).at[0]++;
  assert.equal(compareWorlds(camp,shifted,{mode:'style',reason:'只换画风'}).status,'changed');
  assert.equal(compareWorlds(camp,light,{mode:'replan',locks:['pets']}).status,'changed');
});

test('change the terrain with the same cards, and the cards on the same terrain. Append in both directions',()=>{
  for(const landform of ['valley','coast','ridge']){
    const combined = designWorld({...dusk.input,world:{...dusk.input.world,landform}}).camp;
    if (landform!=='valley') {
      assert.equal(compareWorlds(camp,combined,{mode:'replan'}).status,'distinct');
      assert.notDeepEqual(combined.line.lanes,camp.line.lanes);
    }
    for(const id of ['pets','td']){
      const input={title:'同一愿望换玩法',plays:[id],world:{landform,seed:248}};
      const solo=designWorld(input).camp;
      assert.deepEqual(reviewWorld(solo,input).issues,[]);
      assert.notDeepEqual(solo.pieces[0].features,combined.pieces[0].features);
      assert.equal(!!solo.line,id==='td');
      assert.equal(!!solo.pets,id==='pets');
      const added=edit(gameOf(solo),{op:'addPlay',id:id==='td'?'pets':'td'});
      const after=reviewWorld(added.camp,{plays:['pets','td'],world:{landform}},
        {source:solo,mode:'append',reason:'在原图追加另一张玩法卡'});
      assert.deepEqual(after.issues,[]);
      assert.equal(after.comparison.status,'retained');
    }
  }
});

test('landmarks, encounter content and routes come from the selected habitats',()=>{
  const short = designWorld({...dusk.input,world:{...dusk.input.world,habitats:2}}).camp;
  const crystals = s => s.pieces.filter(p=>s.presentation.pieces[p.id]==='crystal');
  assert.equal(crystals(short).length,0);
  assert.ok(crystals(camp).length);
  const ore=camp.pieces.filter(p=>p.pet)[2];
  assert.ok(crystals(camp).every(p=>Math.hypot(p.at[0]-ore.at[0],p.at[2]-ore.at[2])<9));
  const salt = designWorld({...dusk.input,world:{...dusk.input.world,landform:'coast'}}).camp;
  assert.notDeepEqual(salt.pets.kinds,camp.pets.kinds);
  assert.notDeepEqual(salt.worldPlan.trails,camp.worldPlan.trails);
});

test('short and long shores, arrival rows and highlands leave room for interactions',()=>{
  for(const [landform,seed,habitats,approaches] of [
    ['valley',1,2,1],['valley',87162,5,3],['ridge',1,5,2],['ridge',87162,4,1],
    ['coast',1,5,3],['coast',999999,0,1],['coast',87162,3,0],
  ]) {
    const input={title:'另一张图',plays:[...(habitats?['pets']:[]),...(approaches?['td']:[])],
      world:{landform,seed,pace:'short',...(habitats?{habitats}:{}),...(approaches?{approaches}:{})}};
    const s=designWorld(input).camp;
    assert.deepEqual(reviewWorld(s,input).issues,[]);
    assert.deepEqual(checkBuild(s.name,gameOf(s)),[]);
  }
});

test('turn off structures, switch art, restore, separate both plays and reopen each revision',()=>{
  const g=gameOf(camp);
  const bare=edit(g,part('defences',false));
  const retro=edit(bare,part('artStyle','retro'));
  assert.equal(compareWorlds(bare.camp,retro.camp,{mode:'style',reason:'只调画法'}).status,'retained');
  assert.equal(withParts(retro.camp).line.builds.length,0);
  const back=edit(retro,part('defences',true),part('artStyle','cel'));
  assert.deepEqual(back,g);
  for(const id of ['pets','td']){
    const off=toggle(back,id,false);
    const active=withParts(off.camp);
    assert.deepEqual(active.plays,[id==='td'?'pets':'td']);
    assert.equal(!!active.waves,id!=='td');
    assert.equal(!!active.pets,id!=='pets');
    assert.notEqual(playSaveSlot('w',off.camp),playSaveSlot('w',camp));
    assert.deepEqual(toggle(off,id,true),g);
  }
});

// The controller walks these known paths. No teleports, inserted gold,
// artificial hits, recruited allies or modified timers.
function walk(sc, x, z, interact=false) {
  const events=[];
  for(let i=0;i<64;i++) {
    const rows=run(sc,.125,(t,ch)=>{
      const dx=x-ch.feet[0], dz=z-ch.feet[2], d=Math.hypot(dx,dz);
      return {move:d>.35?[dx/d,dz/d]:[0,0],sprint:true,camYaw:Math.atan2(dx,dz),talk:interact && d<2 && t<.05};
    });
    events.push(...rows.flatMap(r=>r.mods || []));
    if (interact && events.some(e=>e.type==='earned')) break;
    if (!interact && Math.hypot(sc.ch.feet[0]-x,sc.ch.feet[2]-z)<.55) break;
  }
  assert.ok(Math.hypot(sc.ch.feet[0]-x,sc.ch.feet[2]-z)<2,'could not walk to '+[x,z]);
  return events;
}

test('approach, stun and recruit, talk, wait, recall and inflict damage with the partner',()=>{
  const retry=retryEncounter(R,withParts(camp)).timeline[0];
  assert.ok(retry.missed && retry.retry.hits>0 && retry.joinedAt>retry.wokeAt);
  const visit=fieldVisit(R,withParts(camp));
  assert.ok(!visit.opening.direct && !visit.opening.attempt.asleep && visit.opening.attempt.hits>0);
  assert.equal(visit.contact.opened,visit.contact.id);
  assert.ok(visit.wait.waiting && !visit.wait.post && !visit.wait.drift && visit.wait.returned);
  assert.ok(visit.fight.hit.dmg>0 && visit.fight.hit.strong);
});

for(const raw of [camp,light]) test(raw.title+' · walk, loot, return, deploy, defend, settle and start again',()=>{
  const s=withParts(raw);
  const posts=s.pieces.filter(p=>p.kind==='post');
  const used=[];
  const rows=proveNights(R,s,{nights:2,tries:1,secs:90,strategy:{
    fight:false,tree:s.grow.tree.map(n=>n.id),
    prepare({night,sc,partners,line,waves,gold}) {
      assert.equal(waves.hour,partners?'day':null);
      assert.ok(waves.waitingForCall());
      used.push(waves);
      if(night===1) {
        if(partners) {
          assert.ok(meet(sc,partners).timeline[0]?.joinedAt);
          walk(sc,0,9); walk(sc,0,23); walk(sc,0,31);
        } else {
          walk(sc,0,-5);walk(sc,5,-1);
        }
        const before=gold();
        const chest=partners ? walk(sc,-3,35,true) : walk(sc,5,6,true);
        assert.ok(chest.some(e=>e.type==='chest'));
        assert.equal(gold()-before,partners?18:12);
        if(partners) {
          walk(sc,0,24); walk(sc,0,10); walk(sc,0,-3);
          const id=partners.readout().roster[0].id;
          assert.ok(partners.train(id));
          assert.equal(gold(),before+18-s.pets.cost);
          const frames=run(sc,36);
          assert.equal(frames.flatMap(f=>f.mods||[]).filter(e=>e.type==='dusk').length,1);
          assert.equal(waves.hour,'dusk');
          assert.ok(waves.waitingForCall());
        } else walk(sc,5,-3);
      }
      if (partners) {
        const roster=partners.readout().roster;
        assert.equal(roster.length,1);
        assert.equal(roster[0].training,1);
        assert.ok(line.station(roster[0].id,posts[0].id));
      }
    },
    plan:()=>[0,3,1,4,2,5].filter(i=>!s.pets||i!==0).map(i=>({post:posts[i].id,what:s.line.builds[0].id})),
    spend({waves}) { assert.equal(waves.hour,s.pets?'night':null); },
  }});
  assert.equal(rows.length,2);
  assert.ok(rows.every(r=>r.held && r.put>0 && !r.timedOut));
  assert.ok(rows[1].enemy>rows[0].enemy && rows[1].tree.length);
  if(s.pets) {
    assert.ok(rows.every(r=>r.pets.roster[0].hits>0));
    assert.ok(used.every(w=>w.hour==='dawn'));
  }
});
