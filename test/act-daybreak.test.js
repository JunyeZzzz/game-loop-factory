import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { daybreak } from '../scripts/daybreak.mjs';
import { makeScene, run } from '../src/act/sim.js';
import { nearestTarget, targetsOf, groundTargetOf, pointAt } from '../src/act/modes.js';
import { nextRun } from '../src/act/world.js';
import { cleanMeta } from '../src/act/save.js';
import { runPanel } from '../src/act/panel.js';
import { buildLevel } from '../src/act/level.js';
import { reviewWorld } from '../src/act/world-review.js';
await R.init();
const spec = daybreak();
function play(t, given = spec, meta) {
  const sc = makeScene(R, given, { combat: true, meta });
  t.after(() => { sc.cb.nav.dispose(); sc.phys.world.free(); });
  run(sc, .12);
  const mod = id => sc.mods.find(m => m.id === id);
  return { sc, w: mod('waves'), l: mod('line'), p: mod('pets'), np: mod('people'), state: sc.world.state };
}
const touch = sc => run(sc, .09, t => ({talk: t < .025})).flatMap(s => s.mods);
function approach(sc, at) {
  sc.ch.teleport(at,0);
  run(sc,.15);
}

test('free placement distinguishes a wall, invalid clearance, a second valid site and fixed posts', t => {
  const {sc,l,state,w} = play(t);
  const pick = (x,z) => {
    const a=[x,sc.level.groundAt(x,z),z];
    return nearestTarget(targetsOf(sc.mods),a,2.6) || groundTargetOf(sc.mods,a);
  };
  assert.deepEqual([...w.incoming], ['road1', 'road2']);
  const wall = l.buildAt([0,2,7],'barricade');
  assert.ok(wall);
  assert.equal(pick(.15,7).id,wall.id);
  assert.equal(pick(1.5,7).ok,false);
  const second=pick(2,7);
  assert.ok(second.ground && second.ok);
  pointAt(sc.mods,second);
  l.choose(l.choice().options.findIndex(o => o.mark === 'bolt'));
  assert.equal(l.placements().length,2);
  assert.equal(pick(2,7).id,l.placements()[1].id);
  assert.equal(nearestTarget([{id:'fixed',at:[0,0,0]}],[2,0,0],2.6).id,'fixed');
  const oldGold = state.wallet.gold;
  const bow=l.placements()[1];
  const upgrade=()=>{l.point(bow.id);l.choose(l.choice().options.findIndex(o=>o.name.includes('破阵弩')&&o.name.includes('用琥珀晶')));};
  upgrade();
  assert.equal(bow.lv,0);
  assert.equal(state.wallet.gold,oldGold);
  for(const p of sc.level.spots.filter(p=>p.form==='ore').slice(0,3)) approach(sc,p.at);
  assert.equal(sc.world.bag.count('amber'),3);
  upgrade();
  assert.equal(bow.def.shoots.pierce,true);
  assert.equal(sc.world.bag.count('amber'),0);
  assert.equal(state.wallet.gold,oldGold);
  assert.equal(bow.paid,30);
});

test('empty bag, independent book, paid journey, services, same-species ownership and safe return',t=>{
  const {sc,np,p,w,state,l} = play(t);
  p.useGallery(true);p.open();
  const list=()=>p.choice().collection.entries;
  assert.deepEqual(list(),[]);
  p.browse('book');
  assert.equal(list().length,4);
  assert.ok(list().every(e=>!e.model));
  p.cancel();
  state.wallet.gold=7;
  touch(sc);np.choose(0);
  assert.match(np.choice().about,/还差/);
  assert.equal(state.wallet.gold,7);
  np.cancel();state.wallet.gold=74;
  touch(sc);np.choose(0);
  assert.equal(state.wallet.gold,66);
  assert.equal(w.call(),null);
  run(sc, .25);
  assert.ok(sc.ch.feet[0]>90);
  // Walk through the actual doorway to the central counter.
  run(sc,2.8,()=>({move:[0,1]}));
  assert.equal(np.act(),'选伙伴');
  touch(sc);np.choose(0);
  assert.equal(state.wallet.gold,48);
  assert.equal(state.crew.roster[0].id,'sprig');
  assert.equal(sc.cb.foes.find(f=>f.id==='wild-kind1').gone,false);
  touch(sc);np.choose(0);
  assert.match(np.choice().about,/已经入队/);
  assert.equal(state.wallet.gold,48);
  np.cancel();
  for(const [x,goods] of [[95,'ranger'],[117,'vest']]){
    approach(sc,[x,.22,1.77]);
    const ev=touch(sc);
    assert.equal(np.readout().open,null);
    const shop=np.shop(ev.find(e=>e.type==='shop').id);
    assert.ok(shop);
    shop.buy(goods);
    assert.equal(sc.world.bag.count(goods),1);
  }
  assert.ok(sc.world.equip.put('vest'));
  state.wallet.gold=0;
  np.extra().press();
  run(sc,.25);
  assert.ok(sc.ch.feet[0]<12);
  assert.equal(state.wallet.gold,0);
  assert.ok(w.waitingForCall());
  assert.equal(l.build('post1','longbow'),false);
  assert.equal(sc.world.bag.count('ranger'),1);
  state.wallet.gold=2;
  assert.ok(l.build('post1','longbow'));
  assert.equal(l.build('post2','longbow'),false);
  for(const a of sc.level.spots.filter(p=>p.form==='berry').slice(0,2)) approach(sc,a.at);
  p.open();
  const cmd=word=>p.choose(p.choice().options.findIndex(o=>o.name.startsWith(word)));
  const power=list()[0].max;
  cmd('强体');cmd('换配色');
  assert.equal(list()[0].max,power+8);
  assert.equal(list()[0].dye,'#f45745');
  assert.equal(sc.world.bag.count('berry'),0);
  p.browse('book');
  assert.equal(list().filter(x=>x.known).length,1);
  assert.equal(list().length,4);
  const next=nextRun(sc.world.meta(),spec,{rest:true}).meta;
  const saved=cleanMeta(next,{items:sc.world.items}).meta;
  assert.equal(saved.crew.roster[0].dye,'#f45745');
  assert.equal(saved.crew.roster[0].vigor,1);
  assert.equal(saved.equip.body,'vest');
});

test('wave hits keep their damage without indefinite recovery, a steadfast boss breaks poise in place',t=>{
  const {sc,w,np}=play(t);
  w.call();run(sc,.25);
  assert.equal(w.incoming, null);
  assert.notEqual(np.act(), '乘车');
  const f=sc.cb.foes.find(x=>x.lane&&!x.dormant);
  const hit=(f,n)=>sc.cb.strike(f.id,{dmg:1,knock:7,poise:n},[0,2,0],'tower');
  const initial=f.hp;
  hit(f,4);const reaction=f.act;
  assert.equal(reaction.kind,'stagger');
  assert.ok(Math.hypot(...reaction.knock)>0);
  for(let i=0;i<4;i++){run(sc,.15);hit(f,1);}
  assert.equal(f.hp,initial-5);assert.equal(f.act,reaction);
  assert.ok(reaction.t>.4);
  run(sc,.45);assert.notEqual(f.act,reaction);
  sc.cb.wake('wave-3');
  const boss=sc.cb.foes.find(x=>x.def.steadfast);
  hit(boss,1);assert.ok(!['hurt','stagger'].includes(boss.act?.kind));
  hit(boss,16);
  assert.equal(boss.act.kind,'stagger');assert.equal(Math.hypot(...boss.act.knock),0);
});

test('result offers preparation and an automatic next map waits for a call after closing',()=>{
  let advanced=0;
  const report=runPanel({title:'胜利',next:'第二夜',rest:true,go:()=>advanced++});
  assert.match(report.closeText,/整备/);
  assert.equal(report.detail(report.sections()[0].cells[0]).actions[0].label,'回营整备');
  report.act(null,'go');assert.equal(advanced,1);
  const to=structuredClone(spec);to.name='another';to.waves.manual=false;
  const meta=nextRun({wallet:{gold:10},stats:{},world:{},bag:[],equip:{}},spec,{rest:true,to}).meta;
  assert.equal(buildLevel(to,{meta}).waves.manual,true);
  assert.equal(to.waves.manual,false);
});

test('moving after a light swing releases the tail, never the windup or the hit', t => {
  const { sc } = play(t);
  const { hero } = sc.cb;
  hero.armed = true;
  const start = [...sc.ch.feet];
  run(sc, .34, s => ({ move: [0, 1], attack: s < .035 }));
  const a = hero.act;
  assert.equal(a?.kind, 'swing');
  assert.ok(a.planted && a.t >= a.spec.windup + a.spec.active);
  assert.ok(Math.hypot(start[0] - sc.ch.feet[0], start[2] - sc.ch.feet[2]) < .05);
  run(sc, .15, () => ({ move: [0, 1] }));
  assert.ok(a.t < a.spec.windup + a.spec.active + a.spec.recover);
  assert.equal(hero.act, null);
  assert.ok(sc.ch.feet[2] > start[2] + .03);
});

test('oil damages vulnerable enemies despite plate, the same target bounces an ordinary bolt', t => {
  const { sc, l } = play(t);
  const tower = l.buildAt([0,2,7], 'oil');
  const shell = sc.cb.foes.find(f => !f.dormant && f.type === 'shell');
  assert.equal(l.shotDmg(spec.line.builds[0].shoots, shell), 0);
  const hp = shell.hp;
  shell.ch.teleport(tower.at, 0);
  run(sc, .56);
  assert.ok(shell.hp < hp);
});

test('four lanes, real mixed defence, battle drops and a second editable dawn', { timeout: 180000 }, t => {
  const { sc, w, l } = play(t);
  const posts = ['post1', 'post6', 'post2', 'post3', 'watch-0', 'watch-1'];
  const builds = ['turret', 'ballista', 'ballista', 'tar', 'ballista', 'turret'];
  let n = 0;
  const build = () => {
    while (n < builds.length && l.build(posts[n], builds[n])) n++;
  };
  build();
  w.call();
  const lanes = new Set();
  for (let i = 0; i < 132 && !w.held && !l.lost; i++) {
    run(sc, 1);
    for (const f of sc.cb.foes) if (f.lane && !f.dormant && f.hp > 0)
      lanes.add(sc.level.foes.find(e => e.id === f.id).from);
    build();
  }
  assert.equal(lanes.size, 4);
  assert.ok(w.held && !l.lost);
  assert.equal(n, builds.length);
  const amber = sc.world.bag.count('amber');
  assert.ok(amber >= 4 && sc.world.bag.count('berry') > 0);
  const { meta } = nextRun(sc.world.meta(), spec, { rest: true });
  const saved = cleanMeta(JSON.parse(JSON.stringify(meta)), {items: sc.world.items}).meta;
  const again = play(t, spec, saved);
  assert.equal(again.sc.world.bag.count('amber'), amber);
  assert.deepEqual(again.l.placements().map(b => b.base.id), l.placements().map(b => b.base.id));
  assert.ok(again.w.waitingForCall());
  assert.ok(again.l.build('watch-2', 'oil'));
  assert.ok(again.w.call());
});

test('the shop and the field can supply two individuals of the same species, a cabin has loot', t => {
  const { sc, p } = play(t);
  const chest = sc.level.spots.find(s => s.id.endsWith('-provisions'));
  approach(sc, [chest.at[0], chest.at[1] + .25, chest.at[2] + 1.15]);
  touch(sc);
  assert.ok(sc.mods.find(m => m.id === 'things').readout().opened.includes(chest.id));
  assert.equal(p.adopt('sprig'), '');
  const wild = sc.cb.foes.find(f => f.id === 'wild-kind1');
  approach(sc, [wild.ch.feet[0], wild.ch.feet[1], wild.ch.feet[2] + 1.1]);
  assert.equal(p.recruit(wild), false);
  sc.cb.strike(wild.id, { dmg: 99, knock: 0, poise: 2 }, sc.ch.feet, 'hero');
  run(sc, .16);
  touch(sc);
  p.cancel();
  p.useGallery(true); p.open();
  assert.deepEqual(p.choice().collection.entries.map(x => x.id).sort(), ['sprig', 'wild-kind1']);
  p.browse('book');
  assert.equal(p.choice().collection.entries[0].status, '已收服 ×2');
});

test('four outdoor routes are open, every cabin threshold can be walked and a closed door fails review', t => {
  const request = { plays: spec.plays, world: { approaches: 4, habitats: 4, cycle: 'watch' } };
  assert.deepEqual(reviewWorld(spec,request).issues, []);
  const { sc } = play(t);
  const cabins = sc.level.rooms.filter(r => sc.level.spots.some(p => p.id === r.id + '-provisions'));
  assert.equal(cabins.length, 4);
  const things = sc.mods.find(m => m.id === 'things');
  for (const r of cabins) {
    const angle = r.yaw * Math.PI / 180, dx = Math.sin(angle), dz = Math.cos(angle);
    const x = r.at[0]-dx*(r.d/2+2.5), z = r.at[2]-dz*(r.d/2+2.5);
    approach(sc, [x, sc.level.groundAt(x,z)+.2, z]);
    run(sc, 1.35, () => ({ move: [dx, dz] }));
    const id = r.id + '-provisions';
    assert.equal(things.readout().near?.id, id);
    touch(sc);
    assert.ok(things.readout().opened.includes(id));
  }
  const blocked = structuredClone(spec);
  blocked.pieces.find(p => p.id === cabins[0].id).door = 'none';
  assert.ok(reviewWorld(blocked,request).issues.some(i => i.includes('进屋通路受阻')));
});
