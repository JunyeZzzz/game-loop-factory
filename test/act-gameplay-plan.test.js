import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import R from '@dimforge/rapier3d-compat';
import { nameLeaves, gameplayInstructions, HABITS, MOVES, RAIDS } from '../src/act/gameplay-brief.js';
import { applyOrders, orderOptions } from '../src/act/guard-orders.js';
import { abilities, reactions, threats } from '../src/act/tactics-rules.js';
import { reviewTactics } from '../src/act/gameplay-review.js';
import { buildGraph } from '../src/act/graph-build.js';
import { auditGraph } from '../src/act/graph-review.js';
import { readGraph } from '../src/act/region-graph.js';
import { PLAYS } from '../src/act/plays.js';
import { firstGeneration } from '../src/act/first.js';
import { firstPrompt, apply, checkBuild } from '../src/act/remake.js';
import { workFile, parseWork } from '../platform/src/works.js';
import { generationGrammar } from '../scripts/world-grammar.mjs';
import { fromWish } from '../scripts/world-drafts.mjs';
import { playSwitches, withParts } from '../src/act/parts.js';
import { makeScene, run } from '../src/act/sim.js';
import { meet } from '../src/act/first-journey.js';
import { proveNights } from '../src/act/hold.js';
await R.init();

const file=path=>new URL('../'+path,import.meta.url);
const read=path=>fs.readFileSync(file(path),'utf8');
const briefOf=name=>JSON.parse(read('docs/data/gameplay/'+name+'.json'));
const digest=s=>createHash('sha256').update(s).digest('hex');

test('every route correction has one review location. Each new experience and rule must be wired or explicitly tracked',()=>{
  const rules=read('docs/20-路线.md').split('### 11.2')[1].split('### 11.3')[0];
  const expected=[...rules.matchAll(/^(\d+[a-z]?)\. /gm)].map(m=>m[1]).sort();
  const table=read('docs/31-工厂验收.md').split('<!-- principles:start -->')[1].split('<!-- principles:end -->')[0];
  const coverage=[...table.matchAll(/^\| ([\d、a-z]+) \| `([^`]+)`/gm)];
  assert.ok(expected.includes('13b')&&expected.includes('44'));
  assert.deepEqual(coverage.flatMap(m=>m[1].split('、')).sort(),expected);
  for(const [,ids,path] of coverage) assert.ok(fs.statSync(file(path)).isFile(),ids);
  assert.deepEqual(HABITS,Object.keys(reactions));
  assert.deepEqual(MOVES,Object.keys(abilities));
  assert.deepEqual(RAIDS,Object.keys(threats));
  for(const card of Object.values(PLAYS)) {
    assert.ok(gameplayInstructions().includes(card.loop.run));
    assert.ok(gameplayInstructions().includes(card.grow.web.join('，')));
    for(const moment of card.experiences) {
      if (moment.id==='inventory') continue; // SU.22a, reported to the author, not covered by a chest.
      assert.ok(moment.first.length&&moment.edit.length,moment.id);
    }
  }
});

// Small synthetic control. Real wishes and decoder output are read separately.
const testPlan={title:'甲',plays:['pets','td'], tactics:{funds:32,bond:[5,18,22,'成长'],hunts:[['甲','风','风','追击',12,'连射','贯穿','火'],['乙','云','雷','蓄爆',25,'牵制','爆裂','风']],fort:[30,22,30],army:[['木','火','重甲'],['雪','风','快袭']],sorties:[[1,1,4],[0,2,5],[0,0,8]]},graph:{ground:'land',origin:['家','camp',12,2],branches:[['甲','rock','家','path','北',25,10,2],['乙','ore','家','path','东',25,10,2]],paths:[],bridges:[],supplies:[['甲',20]],entrances:[['山','rock','家','南',28,10,2],['谷','rock','家','西',28,10,2]],cycle:'watch'},cannot:[]};
const build=(plan=testPlan)=>({camp:buildGraph(plan).camp,dungeons:{}});
const edit=(g,...changes)=>apply(g.camp.name,g,changes);
const again=g=>{
  assert.deepEqual(checkBuild(g.camp.name,g),[]);
  const f=workFile({name:'对照',base:'original'},g,'test');
  assert.ifError(f.why);
  return parseWork(f.body).game;
};
function advance(game,...changes) {
  const r=edit(game,...changes);
  assert.ifError(r.why);
  return again(r.game);
}
test('planner cannot silently downgrade to layout only. Old blueprints remain valid',async()=>{
  const {tactics,...old}=build().camp.worldPlan.request;
  assert.ok(build(old).camp.pets);
  const result=await firstGeneration(R,'独立设计',{directed:true,rounds:0,answer:async()=>old});
  assert.match(result.why,/tactics/);
  const tell=firstPrompt('camp',build(),'改一波');
  assert.match(tell,/tactics/);
  assert.ok(tell.includes(JSON.stringify(tactics)));
});
test('same terrain, changed response. Detect lost effects, missed income, activation or lane and support intentional simplification',()=>{
  const s=build().camp;
  const inspect=o=>reviewTactics(o,testPlan);
  assert.deepEqual(inspect(s).issues,[]);
  assert.ok(inspect(s).gaps.some(x=>x.includes('随身物品')));
  for(const drop of [
    x=>delete x.pets.kinds.kind2.skills[0].slow,
    x=>delete x.pets.kinds.kind1.skills[1].pierce,
    x=>delete x.foeKinds.kind2.bolt,
    x=>x.pets.orders='menu',
    x=>x.pieces.find(p=>p.kind==='chest').drops=[],
    x=>x.waves.table[0].from=x.waves.table[1].from,
    x=>x.waves.manual=false,
    x=>x.harder.hp=0,
    x=>x.start.gold=0,
    x=>x.plays=['td'],
    x=>delete x.grow.hero,
    x=>x.pieces=x.pieces.filter(p=>p.kind!=='post'),
  ]) {
    const bad=structuredClone(s);
    drop(bad);
    assert.ok(inspect(bad).issues.length,String(drop));
  }
  const simplified=structuredClone(testPlan);
  simplified.tactics.hunts[0][3]='熟睡';
  const easy=build(simplified).camp;
  assert.ok(inspect(easy).issues.length);
  const result=reviewTactics(easy,simplified);
  assert.deepEqual(result.issues,[]);
  assert.ok(result.alternatives.some(text=>text.includes('熟睡')));
  assert.deepEqual(easy.worldPlan.request.graph,s.worldPlan.request.graph);
  assert.ok(easy.pieces.find(p=>p.pet).resting);
});
test('change a habitat, wave, economics and environment, protect locked areas and manual adjustments across saves',()=>{
  const g=again(build());
  const hunt={op:'tactics',id:'甲',habit:'伏击',basic:'爆裂',hp:19};
  const lock=advance(g,{op:'region',id:'甲',lock:true});
  assert.match(edit(lock,hunt).why,/锁定/);
  const custom=structuredClone(g);
  custom.camp.foeKinds.kind1.hp=99;
  assert.match(edit(custom,hunt).why,/手调/);
  assert.equal(custom.camp.foeKinds.kind1.hp,99);
  const h=advance(g,hunt);
  const next=advance(h,{op:'tactics',wave:1,lane:0,enemy:0,count:8});
  const paid=advance(next,{op:'tactics',fee:20,tower:24});
  const z=advance(paid,{op:'region',id:'乙',cover:'snow'}).camp;
  assert.equal(z.foeKinds.kind1.hp,19);
  assert.equal(z.pets.kinds.kind1.skills[0].splash,5);
  assert.equal(z.pets.kinds.kind1.skills[1].cost,20);
  assert.equal(z.waves.table[0].from.length,2);
  assert.equal(z.line.builds[0].cost,24);
  assert.deepEqual(z.waves.table.slice(1),g.camp.waves.table.slice(1));
  assert.deepEqual(reviewTactics(z,z.worldPlan.request).issues,[]);
  assert.deepEqual(z.pieces.filter(p=>p.pet).map(p=>p.at),g.camp.pieces.filter(p=>p.pet).map(p=>p.at));
});
test('detach either card through the editor. The retained experience and source blueprint survive re-open and restore',()=>{
  const g=again(build());
  for(const card of playSwitches(g.camp)) {
    const toggle=(game,v)=>advance(game,...card.parts.map(id=>({op:'part',id,v})));
    const off=toggle(g,false), s=withParts(off.camp);
    const selected=testPlan.plays.filter(x=>x!==card.id);
    assert.deepEqual(s.plays,selected);
    const report=reviewTactics(s,testPlan,{selected});
    assert.deepEqual(report.issues,[]);
    assert.ok(!report.experiences.includes('together'));
    assert.deepEqual(toggle(off,true),g);
  }
});

test('a missing card triggers a retry before delivery. An invalid link must use an actual target. Authored simplification is never replanned',async()=>{
  const raw=structuredClone(testPlan);
  raw.tactics.hunts[0][7]='冰';
  const intent={收服:'是',守卫:'是',cover:'camp',地貌:'陆地'};
  const ledger=[];
  const r=await firstGeneration(R,'组合',{directed:true,answer:async(messages,phase)=>{
    ledger.push(phase.step);
    if(phase.step==='intent') return intent;
    if(phase.step==='defence') return {lanes:2,waves:3,cycle:'watch',funds:32,routes:false};
    if(phase.step==='orders') return {opening:0,price:0,site:'自由',cover:'自由',amount:0,build:false,upgrade:false,units:Array(3).fill('自由'),merge:false};
    if(phase.step==='formation') return {names:['木','雪'],lanes:[1,2,0]};
    if(phase.step==='match') {
      assert.equal(phase.options.length,1);
      return {beats:['雷']};
    }
    return ledger.length===3?{...raw,plays:['pets']}:raw;
  }});
  assert.ifError(r.why);
  assert.deepEqual(ledger,['intent','defence','plan','plan','formation','orders','match']);
  assert.equal(r.rejected.length,1);
  assert.equal(r.game.camp.pets.kinds.kind1.skills[0].beats,'雷');
  assert.equal(build(raw).camp.pets.kinds.kind1.skills[0].beats,'冰');
  assert.equal(r.design.tactics.hunts[1][7],raw.tactics.hunts[1][7]);
});

const wishCases=['mist','dusk','ember-plus','snow-probe'];
for(const id of wishCases) test(id+' · raw wish, every reply, compiled work and external requirements',async()=>{
  const log=briefOf(id+'.trace'),brief=briefOf(id);
  assert.equal(log.source,'local-inference');
  assert.equal(log.wish,brief.wish);
  if(id==='ember-plus') {
    assert.equal(brief.wish,briefOf('holdout').wish);
    assert.deepEqual(log.attempts.slice(0,3),briefOf('ember.trace').attempts.slice(0,3));
    const decisions=JSON.parse(log.attempts.at(-1).raw);
    assert.ok(decisions.build&&decisions.upgrade);
    assert.deepEqual(decisions.units,brief.expect.assaults);
  }
  if(['mist','dusk'].includes(id)) assert.equal(brief.wish,JSON.parse(read('docs/data/graphs/'+id+'.json')).wish);
  let n=0;
  const result=await firstGeneration(R,brief.wish,{directed:true,graphOnly:true,answer:async(messages,phase)=>{
    const reply=log.attempts[n++];
    assert.equal(phase.step,reply.step);
    const grammar=generationGrammar(phase);
    assert.equal(digest(grammar),reply.grammarDigest);
    assert.equal(messages[0].content,reply.system);
    assert.equal(messages.at(-1).content,reply.request);
    return JSON.parse(reply.raw);
  }});
  assert.ifError(result.why);
  assert.equal(n,log.attempts.length);
  assert.equal(n,log.calls);
  assert.deepEqual(result.rejected,log.rejected);
  assert.deepEqual(result.design,brief.input);
  assert.deepEqual(result.game.camp.worldPlan.adjustments,log.adjustments);
  assert.equal(digest(JSON.stringify(result.game.camp)),log.campDigest);
  const {game}=await fromWish(brief);
  assert.deepEqual(game,JSON.parse(JSON.stringify(result.game)));
  const report=auditGraph(game.camp,brief.input,{expect:brief.expect});
  if(id==='snow-probe') {
    const independent=briefOf('second-holdout');
    assert.equal(brief.wish,independent.wish);
    assert.deepEqual(brief.expect,{...independent.expect,startCover:'snow'});
    const frozen=briefOf('snow.frozen');
    assert.equal(frozen.wish,independent.wish);
    assert.equal(frozen.rejected.length,3);
    assert.match(frozen.why,/第 3 波缺少/);
    assert.equal(log.resumed,5);
    assert.deepEqual(log.attempts,frozen.attempts.slice(0,5));
    assert.ok(result.said.some(s=>s.includes('同名地点')));
    assert.deepEqual(report.issues,['出发区域环境不符','出生点没有高过雪线']);
  } else assert.deepEqual(report.issues,[]);
  assert.ok(!report.tactics.gaps.some(g=>g.includes('无其他目标')));
  const {request}=game.camp.worldPlan;
  const place=request.graph.zones[0][0];
  const locked=advance(game,{op:'region',id:place,lock:true});
  const changed=advance(locked,{op:'tactics',funds:request.tactics.funds+1});
  assert.equal(changed.camp.start.gold,game.camp.start.gold+1);
  assert.deepEqual(changed.camp.worldPlan.locked,[place]);
  assert.deepEqual(changed.camp.pieces,game.camp.pieces);
  assert.deepEqual(changed.camp.pets,game.camp.pets);
  assert.deepEqual(changed.camp.waves,game.camp.waves);
});

function walk(sc,[x,z],radius=.75) {
  for (let n=0;n<180;n++) {
    run(sc,.1,(_,ch)=>{
      const dx=x-ch.feet[0], dz=z-ch.feet[2], d=Math.hypot(dx,dz);
      return {move:d>.25?[dx/d,dz/d]:[0,0],sprint:true,camYaw:Math.atan2(dx,dz)};
    });
    if(Math.hypot(sc.ch.feet[0]-x,sc.ch.feet[2]-z)<radius) return;
  }
  assert.fail('could not walk to '+[x,z]+' from '+sc.ch.feet);
}

function sceneOf(s,act) {
  const sc=makeScene(R,withParts(s),{combat:true});
  try {return act(sc,sc.mods.find(m=>m.id==='pets'));}
  finally {sc.cb.nav.dispose();sc.phys.world.free();}
}
test('telegraphed attack, cancel on stun, no spill after recruitment, real earning and alternative spending',()=>{
  const plan=structuredClone(testPlan);
  plan.tactics.hunts[0][3]='蓄爆';
  const s=build(plan).camp;
  sceneOf(s,(sc,pets)=>{
    walk(sc,[0,19]);
    const events=run(sc,2.1);
    const telegraph=events.flatMap(x=>x.events??[]).find(e=>e.type==='boltMark');
    assert.ok(telegraph);
    assert.ok(sc.cb.marks.length>0);
    const f=sc.cb.foes.find(f=>f.id===telegraph.by);
    sc.cb.strike(f.id,{dmg:f.hp+1},sc.ch.feet);
    assert.ok(f.dazed>0);
    assert.ok(run(sc,.2).some(row=>row.events?.some(e=>e.type==='boltCancelled')));
    assert.equal(sc.cb.marks.length,0);
    assert.ok(meet(sc,pets,{first:f.id}).timeline[0].joinedAt);
    const gold=()=>sc.world.state.wallet.gold;
    assert.equal(gold(),s.start.gold+s.pets.gift);
    assert.ok(pets.train(f.id));
    assert.equal(gold(),s.start.gold+s.pets.gift-s.pets.cost);
    assert.equal(pets.equip(f.id,'move2'),false);
    assert.equal(sc.cb.marks.length,0);
  });
});

const real=id=>build(briefOf(id).input).camp;
const midpoint=(a,b)=>a.map((v,k)=>(v+b[k])/2);
const walkTo=(sc,p)=>walk(sc,[p.at[0],p.at[2]],1.6);
function openChest(sc,s,map,z) {
  const chest=s.pieces.find(p=>p.id==='cache-'+map.zones.indexOf(z));
  const before=sc.world.state.wallet.gold;
  walkTo(sc,chest);
  const trace=run(sc,.2,t=>({talk:t<.05}));
  assert.ok(trace.some(f=>f.mods.some(e=>e.type==='chest')));
  assert.equal(sc.world.state.wallet.gold,before+chest.drops[0].gold);
}
function catchAt(sc,pets,s,map,home,options={}) {
  const i=map.habitats.findIndex(h=>h.home===home);
  const id=s.pieces.filter(p=>p.pet)[i].id;
  const row=meet(sc,pets,{first:id,...options}).timeline[0];
  assert.ok(row.joinedAt&&!row.asleep&&row.hits,JSON.stringify(row));
  return row;
}
test('mist · real bridge circuit, initial skill slows then counters, treasure changes budget, no forced spend or return',()=>{
  const s=real('mist'), map=readGraph(s.worldPlan.request);
  const route=['harbor','ruins','grove','ore','harbor'].map(c=>map.zones.find(z=>z.cover===c));
  sceneOf(s,(sc,pets)=>{
    run(sc,.1);
    assert.ok(pets.guide().text.includes(route[1].name));
    walk(sc,map.start.at);
    for(let i=1;i<route.length;i++) {
      const prev=route[i-1],z=route[i];
      assert.ok(map.edges.some(e=>e.bridge&&[e.a,e.b].includes(prev)&&[e.a,e.b].includes(z)));
      walk(sc,midpoint(prev.at,z.at));
      if(z!==map.start) {
        const row=catchAt(sc,pets,s,map,z);
        if(i>1) {
          assert.equal(row.partnerHit.by,'ally:wild-kind1');
          assert.equal(row.partnerHit.strong,i===3);
          assert.equal(row.partnerHit.dmg,i===3?4:2);
        }
      }
      walk(sc,z.at);
      if(z.cover==='grove') {openChest(sc,s,map,z);walk(sc,z.at);}
      if(i===3) {
        assert.ok(pets.readout().complete);
        assert.equal(pets.guide().why,'return');
        assert.equal(sc.world.state.wallet.gold,60);
      }
    }
    assert.equal(pets.guide(),null);
    assert.equal(pets.readout().roster.length,3);
  });
});

test('mist · same second encounter with a waiting partner, a learned move or training, without moving any actors by hand',()=>{
  const s=real('mist'),map=readGraph(s.worldPlan.request);
  const [first,second]=map.habitats.map(h=>h.home);
  const attempts=['stay','learn','train'].map(way=>sceneOf(s,(sc,pets)=>{
    walk(sc,map.start.at);
    const one=catchAt(sc,pets,s,map,first);
    walk(sc,first.at);
    if(way==='stay') {
      pets.open();
      for(const prefix of [one.name,'留在原地']) {
        const k=pets.choice().options.findIndex(o=>o.name.startsWith(prefix));
        assert.notEqual(k,-1);pets.choose(k);
      }
      run(sc,.1);
    }
    if(way==='learn') assert.ok(pets.equip(one.id,'move2'));
    if(way==='train') assert.ok(pets.train(one.id));
    const budget=sc.world.state.wallet.gold;
    walk(sc,midpoint(first.at,second.at));
    const next=catchAt(sc,pets,s,map,second,{command:way!=='stay'});
    const ally=pets.readout().roster[0];
    if(way==='stay') {
      assert.ok(ally.waiting);
      assert.ok(pets.recall(ally.id));
      assert.ok(!pets.readout().roster[0].waiting);
    }
    return {budget,damage:next.partnerHit?.dmg,hits:ally.hits};
  }));
  assert.deepEqual(attempts.map(a=>a.budget),[20,0,4]);
  assert.equal(attempts[0].hits,0);
  assert.equal(attempts[1].damage,5);
  assert.ok(Math.abs(attempts[2].damage-2.8)<.01);
});

function defend(s,{away=false,nights=1,limit=1}={}) {
  const posts=s.pieces.filter(p=>p.kind==='post');
  const map=readGraph(s.worldPlan.request), field=map.habitats[0].home;
  const dawns=[];
  const rows=proveNights(R,s,{nights,tries:1,secs:120,strategy:{
    fight:false,tree:s.grow.tree.map(k=>k.id),
    prepare({night,sc,partners,line,waves,gold}) {
      dawns.push(waves);
      if(night===1) {
        const one=catchAt(sc,partners,s,map,field);
        openChest(sc,s,map,field);
        walk(sc,field.at);
        if(away) {
          partners.open();
          for(const word of [one.name,'留在原地']) {
            const k=partners.choice().options.findIndex(o=>o.name.startsWith(word));
            assert.ok(k>=0);partners.choose(k);
          }
          run(sc,.1);
        }
        walk(sc,map.start.at,3.5);
        assert.equal(gold(),55);
        assert.ok(partners.train(one.id));
        assert.equal(gold(),39);
        const alert=run(sc,36).flatMap(f=>f.mods||[]).filter(e=>e.type==='dusk');
        assert.equal(alert.length,1);
        assert.ok(waves.hour==='dusk'&&waves.waitingForCall());
        assert.match(waves.readout().next,/减速/);
      }
      const [u]=partners.readout().roster;
      assert.equal(u.training,1);
      if(!away) assert.ok(line.station(u.id,posts[0].id));
      else assert.ok(u.waiting);
    },
    plan:()=>posts.slice(1,1+limit).map(p=>({post:p.id,what:'turret'})),
    spend({waves}) {assert.equal(waves.hour,'night');},
  }});
  if(nights>1) assert.ok(dawns.every(w=>w.hour==='dawn'));
  return rows;
}
test('dusk · vary only stationing. Same trip, same trained partner, same single tower, hero does not attack',()=>{
  const s=withParts(real('dusk'));
  const [waiting]=defend(s,{away:true}),[posted]=defend(s);
  assert.equal(posted.put,1);
  assert.equal(waiting.put,1);
  assert.equal(waiting.enemy,posted.enemy);
  assert.deepEqual(waiting.gold.spent,posted.gold.spent);
  assert.equal(waiting.pets.roster[0].hits,0);
  assert.ok(posted.pets.roster[0].hits>0 && posted.pets.roster[0].damage>0);
  // No requirement to lose, to win at full health or to favour this tactic.
});
test('dusk · a second dawn carries the actual crew and upgrades. Different waves use different lanes',()=>{
  const s=withParts(real('dusk'));
  const rows=defend(s,{nights:2,limit:3});
  assert.equal(rows.length,2);
  assert.ok(rows.every(x=>x.held&&!x.timedOut&&x.pets.roster[0].hits>0));
  assert.equal(rows[1].pets.roster[0].id,rows[0].pets.roster[0].id);
  assert.ok(rows[1].enemy>rows[0].enemy&&rows[1].tree.length);
  const paths=s.waves.table.map(x=>x.from);
  assert.equal(paths[0].length,1);
  assert.equal(paths[1].length,1);
  assert.notDeepEqual(paths[0],paths[1]);
  assert.deepEqual(new Set(paths[2]),new Set([...paths[0],...paths[1]]));
});
test('dusk · reach the snow habitat on foot, cross back to the guarded camp',()=>{
  const s=real('dusk'),map=readGraph(s.worldPlan.request);
  const snow=map.zones.find(z=>z.cover==='snow');
  const edge=map.edges.find(e=>e.bridge&&[e.a,e.b].includes(snow));
  const near=edge.a===snow?edge.b:edge.a;
  sceneOf(s,(sc,pets)=>{
    catchAt(sc,pets,s,map,near);
    walk(sc,near.at);
    const mid=midpoint(near.at,snow.at);
    walk(sc,mid);
    walk(sc,snow.at,3);
    walk(sc,mid);
    walk(sc,near.at);
    walk(sc,map.start.at,3.5);
    assert.ok(sc.cb.hero.hp>0);
    assert.ok(sc.mods.find(m=>m.id==='waves').waitingForCall());
  });
});

const spending={opening:1,price:0,site:'甲',cover:'自由',amount:0,build:true,upgrade:true,
  units:['重甲','快袭','自由'],merge:false};
test('authored prices, free design, and a count of boxes are distinct. Paid branches use the actual tower costs',()=>{
  const wish='有一箱金币，开局一座塔';
  const plan=structuredClone(testPlan);
  plan.tactics.funds=16;
  assert.deepEqual(orderOptions(plan,wish).quotes,[0]);
  assert.deepEqual(orderOptions(plan,'两箱。十金币、25 枚金币、三十金').quotes,[0,10,25,30]);
  const revised=applyOrders(plan,spending,wish);
  assert.equal(revised.tactics.fort[0],16);
  assert.equal(revised.graph.supplies[0][1],22);
  assert.deepEqual(revised.tactics.sorties.map(r=>r[1]),[1,2,0]);
  assert.equal(plan.tactics.fort[0],30);
  assert.throws(()=>applyOrders(plan,{...spending,amount:1},wish),/货币/);
  assert.throws(()=>applyOrders(plan,{...spending,amount:5},wish+'，箱内 5 金'),/不足/);
  assert.throws(()=>applyOrders(plan,{...spending,price:30},wish+'，建塔 30 金'),/无法满足/);
  const unchanged=applyOrders(plan,{...spending,opening:0,units:Array(3).fill('自由'),site:'自由',build:false,upgrade:false},wish);
  assert.deepEqual(unchanged,plan);
  const gate=plan.graph.entrances[0];
  plan.graph.branches.push([...gate.slice(0,3),'path',...gate.slice(3)]);
  assert.throws(()=>readGraph(plan),/地名重复/);
  assert.deepEqual(applyOrders(plan,{...spending,merge:true},wish),revised);
  plan.graph.branches.at(-1)[5]++;
  assert.throws(()=>readGraph(applyOrders(plan,{...spending,merge:true},wish)),/地名重复/);
});

test('frozen holdout · both branches of the first draft can win but it misses the written requirements',async()=>{
  const held=briefOf('holdout'), brief=briefOf('ember'), log=briefOf('ember.trace');
  assert.equal(brief.wish,held.wish);
  assert.deepEqual(brief.expect,held.expect);
  assert.equal(log.wish,held.wish);
  assert.equal(log.rejected.length,2);
  assert.equal(log.source,'local-inference');
  assert.deepEqual(JSON.parse(log.attempts.at(-1).raw),brief.input);
  const {game}=await fromWish(brief);
  assert.equal(digest(JSON.stringify(game.camp)),log.campDigest);
  // Read the written checks recorded before inference. The registry has
  // two explicit assertions for the armoured wave and the price choice.
  const expect={...held.expect,assaults:['快袭','重甲'],buildOrUpgrade:'ruins'};
  const report=auditGraph(game.camp,brief.input,{expect});
  for(const gap of ['单塔预算','区域环境','第 2 波','再建或穿甲']) assert.ok(report.issues.some(i=>i.includes(gap)),gap);
  assert.ok(!report.issues.some(i=>i.includes('初遇'))); // no pets requested
});

function outpost(s,order) {
  const map=readGraph(s.worldPlan.request);
  const here=map.zones.find(z=>z.cover==='ruins');
  const posts=s.pieces.filter(p=>p.kind==='post');
  return sceneOf(s,(sc,pets)=>{
    const waves=sc.mods.find(m=>m.id==='waves'),line=sc.mods.find(m=>m.id==='line');
    const gold=()=>sc.world.state.wallet.gold;
    const hint=()=>waves.chips().find(c=>c.id==='waves-supply');
    assert.equal(pets,undefined);
    assert.equal(waves.hour,null);
    assert.equal(s.line.lanes.length,1);
    assert.equal(posts.length,2);
    assert.ok(line.build(posts[0].id,'turret'));
    const first=line.readout().put[0].id;
    assert.ok(!line.build(posts[1].id,'turret')&&!line.upgrade(first));
    assert.equal(gold(),0);
    assert.ok(hint().text.includes(here.name));
    walk(sc,here.at,1.4);
    openChest(sc,s,map,here);
    assert.equal(hint(),undefined);
    walk(sc,here.at,1.4);
    walk(sc,map.start.at,3.5);
    assert.equal(gold(),30);
    assert.ok(waves.waitingForCall()&&!waves.readout().wave);
    if(order==='more') {
      assert.ok(line.build(posts[1].id,'turret'));
      assert.ok(!line.upgrade(first));
    } else {
      assert.ok(line.upgrade(first));
      assert.ok(!line.build(posts[1].id,'turret'));
    }
    const left=gold();
    assert.ok(waves.call());
    assert.equal(waves.hour,null);
    const strikes=new Map();
    for(let t=0;t<96&&!line.readout().lost&&!waves.held;t++) {
      for(const f of run(sc,1)) for(const e of f.mods||[]) if(e.type==='shot') {
        const role=sc.cb.foes.find(u=>u.id===e.to).def.assault;
        if(!strikes.has(role)) strikes.set(role,new Set());
        strikes.get(role).add(e.dmg);
      }
    }
    assert.ok(waves.held||line.readout().lost);
    assert.equal(waves.readout().wave,2);
    assert.deepEqual([...strikes.keys()],['快袭','重甲']);
    return {left,damage:[...strikes.get('重甲')]};
  });
}
test('standalone defence · walk to the supply cache, open and return. Neither purchase is possible early, both compete for the proceeds',()=>{
  const s=withParts(real('ember-plus'));
  assert.deepEqual(outpost(s,'more'),{left:0,damage:[1]});
  assert.deepEqual(outpost(s,'upgrade'),{left:8,damage:[7]});
});

test('standalone defence · the hero can fight through consecutive runs and the next army grows',()=>{
  const s=withParts(real('ember-plus')), posts=s.pieces.filter(p=>p.kind==='post');
  const rows=proveNights(R,s,{nights:2,tries:1,secs:120,strategy:{
    fight:true,tree:s.grow.tree.map(k=>k.id),plan:()=>posts.map(p=>({post:p.id,what:'turret'})),
  }});
  assert.equal(rows.length,2);
  assert.ok(rows.every(x=>x.held&&!x.timedOut));
  assert.ok(rows[1].enemy>rows[0].enemy&&rows[1].tree.length);
});

test('the requested starting environment is checked at the spawn, independently of remote snow and of the zone label',()=>{
  const plan=structuredClone(testPlan);
  plan.graph.branches[0][1]='snow';
  const expected={expect:{covers:['snow'],startCover:'snow'}};
  const first=auditGraph(build(plan).camp,plan,expected);
  assert.ok(first.issues.some(x=>x.includes('出发区域')));
  assert.ok(!first.issues.some(x=>x.includes('缺少约定的区域')));
  plan.graph.origin[1]='snow';
  const ground=build(plan).camp;
  assert.deepEqual(auditGraph(ground,plan,expected).issues,[]);
  delete ground.pieces.find(p=>p.kind==='terrain').snowLine;
  assert.ok(auditGraph(ground,plan,expected).issues.some(x=>x.includes('雪线')));
});

test('distinguish unreferenced leaves only. A duplicate used as a destination stays invalid and an empty supply list stays empty',()=>{
  const raw=JSON.parse(briefOf('snow-probe.trace').attempts[2].raw);
  assert.throws(()=>readGraph(raw),/地名重复/);
  const duplicate=raw.graph.branches[0][0];
  const labelled=nameLeaves(raw);
  assert.ok(readGraph(labelled));
  assert.equal(raw.graph.branches[1][0],duplicate);
  raw.graph.supplies=[[duplicate,2]];
  assert.throws(()=>readGraph(nameLeaves(raw)),/地名重复/);
  const bare=structuredClone(testPlan);
  bare.graph.supplies=[];
  const out=applyOrders(bare,{...spending,build:false,upgrade:false},'不加金币箱');
  assert.deepEqual(out.graph.supplies,[]);
});

test('second holdout · a replayed regional edit restores snow at the start, preserves manual waves and two consecutive defences',async()=>{
  const source=briefOf('snow-probe'), fixed=briefOf('snow');
  assert.equal(fixed.wish,source.wish);
  assert.deepEqual(fixed.revision.source,source.input);
  assert.deepEqual(fixed.expect,source.expect);
  const before=(await fromWish(source)).game;
  const {game,report}=await fromWish(fixed);
  assert.equal(report.origin,'edited-graph');
  assert.deepEqual(game,advance(before,...fixed.revision.changes));
  for(const k of ['waves','line','foeKinds','start','grow']) assert.deepEqual(game.camp[k],before.camp[k]);
  assert.deepEqual(auditGraph(game.camp,fixed.input,{expect:fixed.expect}).issues,[]);
  const mismatch=structuredClone(fixed);
  mismatch.revision.changes[0].height=2;
  await assert.rejects(fromWish(mismatch),/追改结果与登记/);
  const s=withParts(game.camp);
  assert.ok(!s.pets&&!s.pieces.some(p=>p.pet||p.kind==='chest'));
  const posts=s.pieces.filter(p=>p.kind==='post');
  const rows=proveNights(R,s,{nights:2,tries:1,secs:120,strategy:{
    fight:true,tree:s.grow.tree.map(k=>k.id),
    prepare({waves,sc}) {
      const events=run(sc,36).flatMap(f=>f.mods??[]);
      assert.equal(events.filter(e=>e.type==='dusk').length,1);
      assert.ok(waves.hour==='dusk'&&waves.waitingForCall());
      assert.match(waves.readout().next,/重甲/);
      assert.ok(!waves.chips().some(c=>c.id==='waves-supply'));
    },
    plan:()=>posts.map(p=>({post:p.id,what:'turret'})),
  }});
  assert.equal(rows.length,2);
  assert.ok(rows.every(x=>x.held&&!x.timedOut));
  assert.ok(rows[1].enemy>rows[0].enemy&&rows[1].tree.length);
});
