// Engine fixtures here are hand-written. Actual model outputs are replayed
// separately, including the first user message and any automatic repair.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import R from '@dimforge/rapier3d-compat';
import { readGraph } from '../src/act/region-graph.js';
import { buildGraph } from '../src/act/graph-build.js';
import { auditGraph, topology } from '../src/act/graph-review.js';
import { firstGeneration } from '../src/act/first.js';
import { apply, checkBuild } from '../src/act/remake.js';
import { workFile, parseWork } from '../platform/src/works.js';
import { meet } from '../src/act/first-journey.js';
import { proveNights } from '../src/act/hold.js';
import { makeScene, run } from '../src/act/sim.js';
import { buildLevel } from '../src/act/level.js';
import { playSwitches, withParts } from '../src/act/parts.js';
import { graphGrammar } from '../scripts/world-grammar.mjs';
import { fromWish } from '../scripts/world-drafts.mjs';

await R.init();
const plan={
  title:'构建试验',plays:['pets','td'],
  graph:{ground:'land',start:'A',guard:'A',cycle:'watch',
    zones:[['A',0,0,13,0,'camp'],['B',-24,0,10,1,'grove'],['C',0,30,11,4,'snow'],
      ['D',26,2,10,0,'ore'],['E',0,-32,10,0,'ruins']],
    paths:[['A','B','C','D','A']],bridges:[['A','C']],raids:['E'],
    pets:[['B','木','火'],['C','雾','冰']],supplies:[['D',16]]},
};
const build=input=>buildGraph(input).camp;
const fresh=camp=>({camp,dungeons:{}});
const verify=input=>{
  const s=build(input);
  assert.deepEqual(checkBuild(s.name,fresh(s)),[]);
  assert.deepEqual(auditGraph(s,input).issues,[]);
  return s;
};
const edit=(game,props)=>apply(game.camp.name,game,[{op:'region',...props}]);
const save=game=>{
  assert.deepEqual(checkBuild(game.camp.name,game),[]);
  const file=workFile({name:'保留',base:game.camp.name},game,'test');
  assert.ifError(file.why);
  const copy=parseWork(file.body);
  assert.ifError(copy.why);
  return copy.game;
};

test('connections and contents vary independently of name, ground and cards',()=>{
  const s=verify(plan);
  const tree=structuredClone(plan);
  tree.graph.paths=[['B','A','D']];
  const other=verify(tree);
  // Rewiring a map is useful, but not evidence of a different landscape.
  const comparison=auditGraph(other,tree,{source:s,requireNewLinks:true}).issues;
  assert.ok(comparison.some(i=>i.includes('地貌')));
  assert.ok(!comparison.some(i=>i.includes('连接结构')));
  assert.equal(topology(readGraph(tree)).cycles,0);
  assert.equal(topology(readGraph(plan)).cycles,2);
  tree.graph.ground='water';
  const sea=verify(tree);
  assert.ok(auditGraph(sea,tree,{source:other,requireNewLinks:true}).issues.some(i=>i.includes('连接结构')));
  assert.ok(sea.pieces.some(p=>p.id==='sea'));
  tree.plays=['td'];
  tree.graph.pets=[];
  assert.ok(!verify(tree).pets);
  const solo=structuredClone(plan);
  solo.plays=['pets'];
  for(const k of ['guard','cycle','raids']) delete solo.graph[k];
  solo.graph.paths.push(['A','E']);
  assert.ok(!verify(solo).line);
});

test('no preset fallback, dangling links or silently dropped gameplay',async()=>{
  for (const [patch,why] of [
    [{paths:[]},/没有连接/], [{raids:['未知']},/未知地名/], [{raids:['E','E']},/独立入口/],
    [{paths:[['A','A']]},/原地重复/], [{landform:'coast'},/未支持/], [{pets:[]},/pets/],
  ]) assert.throws(()=>build({...plan,graph:{...plan.graph,...patch}}),why);
  const result=await firstGeneration(R,'原始愿望',{graphOnly:true,rounds:0,answer:async()=>({world:{landform:'coast'}})});
  assert.ok(result.why&&!result.game);
  const fail=await firstGeneration(R,'不支持的玩法',{graphOnly:true,answer:async()=>({cannot:['尚无这种玩法']})});
  assert.deepEqual(fail.cannot,['尚无这种玩法']);
  assert.ok(!fail.game);
});

test('delete a road, drain a crossing or move a partner while keeping the metadata',()=>{
  const s=build(plan);
  const reject=(mutate,re)=>{
    const copy=structuredClone(s);
    mutate(copy);
    assert.ok(auditGraph(copy,plan).issues.some(i=>re.test(i)),String(re));
  };
  reject(c=>{c.pieces=c.pieces.filter(p=>p.kind!=='water');},/没有水面/);
  reject(c=>{c.pieces.find(p=>p.kind==='terrain').features.pop();},/道路没有建成/);
  reject(c=>{c.pieces.find(p=>p.pet).at[0]+=7;},/约定的伙伴/);
  reject(c=>{c.pieces.find(p=>p.kind==='chest').drops[0].gold=1;},/缺少补给/);
  reject(c=>{c.pieces.push({kind:'box',at:[12,0,0],size:[2,6,2],ground:true});},/路面受阻/);
});

test('local edits preserve independent edits, locks, other regions, and old snapshots',()=>{
  const game=save(fresh(build(plan)));
  game.camp.start.gold=76;
  game.camp.parts.artStyle='pixel';
  const other=game.camp.pieces.find(p=>p.id==='area-1-0');
  other.at[0]+=.15;
  const old=structuredClone(game);
  const locked=save(edit(game,{id:'B',lock:true}).game);
  assert.match(edit(locked,{id:'B',cover:'rock'}).why,/锁定/);
  const next=save(edit(locked,{id:'D',gold:42,cover:'ruins',height:2}).game);
  const s=next.camp;
  assert.equal(s.start.gold,76);
  assert.equal(s.parts.artStyle,'pixel');
  assert.deepEqual(s.worldPlan.locked,['B']);
  assert.deepEqual(s.pieces.find(p=>p.id===other.id),other);
  assert.equal(s.pieces.find(p=>p.kind==='chest').drops[0].gold,42);
  assert.deepEqual(s.waves,old.camp.waves);
  assert.deepEqual(s.line,old.camp.line);
  assert.deepEqual(auditGraph(s,s.worldPlan.request).issues,[]);
  const unlocked=edit(next,{id:'B',lock:false}).game;
  assert.match(edit(unlocked,{id:'B',cover:'ore'}).why,/手调/);
  assert.deepEqual(game,old);
});

const read=id=>JSON.parse(fs.readFileSync(new URL('../docs/data/graphs/'+id+'.json',import.meta.url)));
const cases=['dusk','mist'];
for (const id of cases) test(id+' · raw model decisions, retries and shipped snapshot agree',async()=>{
  const trace=read(id+'.trace'), brief=read(id);
  assert.equal(trace.source,'local-inference');
  const grammar=graphGrammar();
  assert.equal(trace.grammarDigest,createHash('sha256').update(grammar).digest('hex'));
  assert.equal(trace.wish,brief.wish);
  assert.deepEqual(JSON.parse(trace.attempts.at(-1).raw),brief.input);
  let i=0;
  const result=await firstGeneration(R,brief.wish,{graphOnly:true,answer:async messages=>{
    const step=trace.attempts[i++];
    assert.equal(messages[0].content,trace.system);
    assert.equal(messages.at(-1).content,step.request);
    return JSON.parse(step.raw);
  }});
  assert.ifError(result.why);
  assert.equal(i,trace.calls);
  assert.deepEqual(result.game.camp.worldPlan.adjustments,trace.adjustments);
  assert.deepEqual(result.rejected,trace.rejected);
  const shipped=JSON.parse(JSON.stringify(result.game.camp));
  // The initially playable blind version put a solid hearth on the
  // junction. Keep its exact bytes, verify the rejection and the only delta.
  const original=id==='mist'?read('mist.frozen.glf').game.camp:shipped;
  assert.equal(createHash('sha256').update(JSON.stringify(original)).digest('hex'),trace.campDigest);
  if (id==='mist') {
    assert.ok(auditGraph(original,brief.input).issues.some(i=>i.includes('路面受阻')));
    const copy=structuredClone(original);
    copy.pieces=copy.pieces.filter(p=>p.id!=='hearth');
    assert.deepEqual(shipped,copy);
  }
  const {game}=await fromWish(brief);
  assert.deepEqual(game,JSON.parse(JSON.stringify(result.game)));
  assert.deepEqual(auditGraph(game.camp,brief.input,{expect:brief.expect}).issues,[]);
});

test('a road failure is repaired in the same design language, with no starter map attached',async()=>{
  const problem=JSON.parse(read('dusk.development-3').attempts[0].raw);
  let retry;
  const result=await firstGeneration(R,'画出独立的世界',{graphOnly:true,answer:async messages=>{
    if(messages.length===2) return structuredClone(problem);
    retry=structuredClone(messages);
    return structuredClone(plan);
  }});
  assert.ifError(result.why);
  assert.equal(result.rejected.length,1);
  assert.equal(result.rejected[0].stage,'地图');
  assert.deepEqual(JSON.parse(retry.at(-2).content),problem);
  assert.equal(retry[1].content,'画出独立的世界');
  assert.ok(retry.at(-1).content.includes('雪岭'));
});

// Follow the declared trail using the character controller. Walk across
// every bridge in both directions from a real spawn. Never teleport.
function walk(sc,[x,z]) {
  for (let n=0;n<180;n++) {
    run(sc,.1,(_,ch)=>{
      const dx=x-ch.feet[0], dz=z-ch.feet[2], d=Math.hypot(dx,dz);
      return {move:d>.25?[dx/d,dz/d]:[0,0],sprint:true,camYaw:Math.atan2(dx,dz)};
    });
    if(Math.hypot(sc.ch.feet[0]-x,sc.ch.feet[2]-z)<.75) return;
  }
  assert.fail('could not walk to '+[x,z]+' from '+sc.ch.feet);
}

for(const id of cases) test(id+' · cross the bridges on foot and return to the start',()=>{
  const {input}=read(id), layout=readGraph(input);
  const paths=new Map([[layout.start.name,[layout.start]]]);
  for(const [name,path] of paths) for(const next of layout.neighbors.get(name)) {
    if(!paths.has(next)) paths.set(next,[...path,layout.zones.find(z=>z.name===next)]);
  }
  const sc=makeScene(R,build(input),{combat:true});
  try {
    for(const {a,b,bridge} of layout.edges) if(bridge) {
      const route=[...paths.get(a.name),b];
      for(const zone of [...route,...route.slice(0,-1).reverse()]) walk(sc,zone.at);
    }
  } finally {
    sc.cb.nav.dispose();
    sc.phys.world.free();
  }
});

test('a combined graph can remove and restore either card and retain its editable design',()=>{
  const input=read('dusk').input;
  const game=save(fresh(build(input)));
  const toggle=(g,id,v)=>{
    const commands=playSwitches(g.camp).find(p=>p.id===id).parts.map(k=>({op:'part',id:k,v}));
    const result=apply(g.camp.name,g,commands);
    assert.ifError(result.why);
    return save(result.game);
  };
  for(const id of input.plays) {
    const off=toggle(game,id,false);
    assert.deepEqual(withParts(off.camp).plays,input.plays.filter(p=>p!==id));
    assert.deepEqual(toggle(off,id,true),game);
  }
});

test('relative placement reports clearance changes without rewriting any connections',()=>{
  const input={title:'同向选址',plays:['pets'],graph:{ground:'water',origin:['主','camp',14,1],
    branches:[['旁','grove','主','bridge','东',24,9,1],['边','ruins','主','bridge','东',24,10,2]],
    paths:[],bridges:[],pets:[['边','岚','风']],supplies:[]}};
  const draft=structuredClone(input), s=verify(input);
  assert.deepEqual(input,draft);
  const {adjustments,request}=s.worldPlan;
  assert.deepEqual(adjustments.map(p=>p.name),['边']);
  assert.deepEqual(request.graph.bridges,[['主','旁'],['主','边']]);
  assert.deepEqual(request.graph.paths,[]);
  assert.deepEqual(auditGraph(s,input,{expect:{islands:3}}).issues,[]);
  assert.ok(auditGraph(s,input,{expect:{islands:4}}).issues.some(i=>i.includes('独立地块')));
  assert.deepEqual(build(request).pieces,s.pieces);
});

test('dusk · take the branch to the grass, stun before capture, let the companion fight in the grove',()=>{
  const s=build(read('dusk').input);
  const sc=makeScene(R,s,{combat:true});
  try {
    const partners=sc.mods.find(m=>m.id==='pets');
    run(sc,.1);
    const first=meet(sc,partners,{first:'wild-kind1'}).timeline[0];
    assert.ok(first.hits>0 && !first.asleep && first.joinedAt>first.dazedAt);
    const second=meet(sc,partners,{first:'wild-kind2',partnerOnly:true}).timeline[0];
    assert.equal(second.partnerHit.by,'ally:'+first.id);
    assert.ok(second.partnerHit.dmg>0 && second.joinedAt);
  } finally {
    sc.cb.nav.dispose();
    sc.phys.world.free();
  }
});

test('dusk · find a partner, claim supplies, train, return before the call, deploy and carry growth across nights',()=>{
  const s=withParts(build(read('dusk').input));
  const posts=s.pieces.filter(p=>p.kind==='post');
  const chest=s.pieces.find(p=>p.id==='cache-1');
  const mornings=[];
  const rows=proveNights(R,s,{nights:2,tries:1,secs:95,strategy:{
    fight:false,tree:s.grow.tree.map(n=>n.id),
    prepare({night,sc,partners,line,waves,gold}) {
      assert.ok(waves.waitingForCall());
      assert.equal(waves.hour,'day');
      mornings.push(waves);
      if(night===1) {
        assert.ok(meet(sc,partners,{first:'wild-kind1'}).timeline[0]?.joinedAt);
        const before=gold();
        walk(sc,[chest.at[0],chest.at[2]]);
        const events=run(sc,.15,t=>({talk:t<.05})).flatMap(f=>f.mods||[]);
        assert.ok(events.some(e=>e.type==='chest'));
        assert.equal(gold(),before+chest.drops[0].gold);
        walk(sc,[-25,0]);
        walk(sc,[0,0]);
        assert.ok(partners.train(partners.readout().roster[0].id));
        assert.equal(gold(),before+chest.drops[0].gold-s.pets.cost);
        const alert=run(sc,36).flatMap(f=>f.mods||[]).filter(e=>e.type==='dusk');
        assert.equal(alert.length,1);
        assert.ok(waves.waitingForCall() && waves.hour==='dusk');
      }
      const [pet]=partners.readout().roster;
      assert.equal(pet.training,1);
      assert.ok(line.station(pet.id,posts[0].id));
    },
    plan:()=>posts.slice(1).map(p=>({post:p.id,what:s.line.builds[0].id})),
    spend({waves}) { assert.equal(waves.hour,'night'); },
  }});
  assert.equal(rows.length,2);
  assert.ok(rows.every(r=>r.held && r.put>0 && !r.timedOut));
  assert.ok(rows[1].enemy>rows[0].enemy && rows[1].tree.length);
  assert.ok(rows.some(r=>r.pets.roster[0].hits>0));
  assert.ok(mornings.every(w=>w.hour==='dawn'));
});

test('blind wish · actual dry areas, complete circuit, supplies, catch all and walk back to port',()=>{
  const blind=read('blind'), brief=read('mist'), input=brief.input;
  assert.equal(blind.wish,brief.wish);
  assert.deepEqual(blind.expect,brief.expect);
  assert.equal(read('mist.trace').system,read('dusk.trace').system);
  const map=readGraph(input), s=build(input);
  const check=auditGraph(s,input,{expect:blind.expect,source:build(read('dusk').input),requireNewLinks:true});
  assert.deepEqual(check.issues,[]);
  assert.equal(check.topology.dryAreas,4);
  const route=blind.route.map(cover=>map.zones.find(z=>z.cover===cover));
  const sc=makeScene(R,s,{combat:true});
  const partners=sc.mods.find(m=>m.id==='pets');
  try {
    walk(sc,route[0].at);
    for (let i=1;i<route.length;i++) {
      const from=route[i-1], to=route[i];
      assert.ok(map.edges.some(e=>e.bridge && [e.a,e.b].includes(from) && [e.a,e.b].includes(to)));
      walk(sc,from.at.map((v,k)=>(v+to.at[k])/2));
      if (to!==map.start) {
        const index=map.habitats.findIndex(p=>p.home===to);
        const target=s.pieces.filter(p=>p.pet)[index];
        const step=meet(sc,partners,{first:target.id}).timeline[0];
        assert.ok(!step.asleep && step.joinedAt && step.hits>0,JSON.stringify(step));
      }
      walk(sc,to.at);
      if (to.cover===blind.cache) {
        const chest=s.pieces.find(p=>p.id==='cache-'+map.zones.indexOf(to));
        walk(sc,[chest.at[0],chest.at[2]]);
        const events=run(sc,.15,t=>({talk:t<.05})).flatMap(f=>f.mods||[]);
        assert.ok(events.some(e=>e.type==='chest'));
        walk(sc,to.at);
      }
    }
    assert.equal(partners.readout().caught.length,3);
    assert.ok(partners.train(partners.readout().roster[0].id));
    run(sc,.1);
    assert.ok(partners.readout().complete);
  } finally {
    sc.cb.nav.dispose();
    sc.phys.world.free();
  }
});

test('island fallback follows dry land per spawn and preserves the original work and authored ranges',()=>{
  const source=build(read('mist').input);
  const saved=JSON.stringify(source);
  const loaded=buildLevel(source);
  const target=loaded.foes.find(f=>f.pet);
  assert.ok(target.wild.rangeHome>0 && target.wild.rangeHome<8);
  assert.equal(JSON.stringify(source),saved);
  const kind=source.foeKinds[target.type];
  kind.rangeHome=3;
  const authored=buildLevel(source);
  assert.equal(authored.foeKinds[target.type].rangeHome,3);
  assert.equal(authored.foes.find(f=>f.id===target.id).wild.rangeHome,undefined);
});

test('mist · walk onto the ruins, miss the first window, re-stun and recruit on dry ground',()=>{
  const sc=makeScene(R,build(read('mist').input),{combat:true});
  try {
    const pets=sc.mods.find(m=>m.id==='pets');
    walk(sc,[0,20]);
    const first=meet(sc,pets,{first:'wild-kind1',missFirst:true}).timeline[0];
    assert.ok(first.missed && first.retry.hits>0 && first.joinedAt>first.wokeAt);
    assert.ok(sc.ch.feet[1]>0);
  } finally {
    sc.cb.nav.dispose();
    sc.phys.world.free();
  }
});

test('controlled same wish allows multiple valid structures without changing rules or styles',async()=>{
  const tree=structuredClone(plan);
  tree.graph.paths=[['B','A','D']];
  const wish='带伙伴回营防守，要有跨水的桥和多处可探索的地方。';
  const variants=[];
  for(const input of [tree,plan]) {
    const result=await firstGeneration(R,wish,{graphOnly:true,rounds:0,answer:async()=>input});
    assert.ifError(result.why);
    variants.push(result.game.camp);
  }
  const [a,b]=variants;
  assert.deepEqual(a.plays,b.plays);
  assert.deepEqual(a.parts,b.parts);
  assert.deepEqual(a.pets,b.pets);
  assert.deepEqual(a.waves,b.waves);
  assert.deepEqual(variants.map(v=>topology(readGraph(v.worldPlan.request)).cycles),[0,2]);
});
