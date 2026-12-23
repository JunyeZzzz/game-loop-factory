// Scrolls, detached controls and actual combat share the same whitebox scene.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import {makeScene,run} from '../src/act/sim.js';
import {checkField} from '../src/act/field.js';
import {checkModes,createTopView} from '../src/act/modes.js';
import {nextRun} from '../src/act/world.js';
import {workshop} from '../scripts/daybreak.mjs';
import {twilight} from '../scripts/twilight.mjs';

await R.init();
const yard=JSON.parse(fs.readFileSync(new URL('../src/act/levels/yard.json',import.meta.url)));
const camp=twilight(workshop());
function play(t,spec=yard){
  const sc=makeScene(R,spec,{combat:true});
  t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
  run(sc,.2);
  const mod=id=>sc.mods.find(m=>m.id===id);
  return {...sc,sc,mod,field:mod('field'),line:mod('line'),waves:mod('waves')};
}

test('元素面板和商人共用库存、价格和背包。存留的卷轴过夜不补发',t=>{
  const {sc,mod,world,field}=play(t,camp);
  const shop=mod('people').shop(camp.field.vendor);
  const left=()=>shop.stock().find(e=>e.item==='water-scroll').n;
  const {wallet}=world.state, before=wallet.gold, stock=left();
  field.open(true);
  const ops=field.choice().options.slice(0,4);
  assert.deepEqual(ops.map(o=>o.price),[2,4,4,6]);
  for(const [i,o] of ops.entries()){
    assert.ok(o.disabled && !o.n);
    field.choose(i);assert.equal(field.armed,null);
  }
  assert.equal(wallet.gold,before);
  assert.ok(field.buy('water'));assert.equal(left(),stock-1);
  assert.equal(shop.buy('water-scroll'),'');assert.equal(left(),stock-2);
  assert.equal(wallet.gold,before-4);
  field.choose(0);field.pointAt([1,0,6]);run(sc,.1);
  assert.equal(world.bag.count('water-scroll'),1);
  assert.equal(field.readout().pools[0].kind,'water');
  const dawn=nextRun(world.meta(),camp,{rest:true}).meta;
  assert.equal(dawn.bag.find(e=>e.item==='water-scroll').n,1);
  assert.equal(left(),stock-2);
});

test('撤回、射程外、施放前背包变化均不施法，只有成功落地扣一张，冷却不返还',t=>{
  const {field,sc,world}=play(t);
  const count=()=>world.bag.count('water-scroll'), p=[3,0,5];
  field.open(true);assert.ok(field.buy('water'));field.choose(0);
  field.pointAt([300,0,300]);run(sc,.08);
  assert.equal(field.armed,'water');assert.equal(count(),1);
  field.pointAt(p);field.cancel();run(sc,.08);
  assert.equal(count(),1);assert.equal(field.cooldown,0);
  field.open(true);field.choose(0);field.pointAt(p);
  assert.ok(world.bag.take('water-scroll'));run(sc,.08);
  assert.equal(field.readout().pools.length,0);assert.equal(field.cooldown,0);
  field.open(false);assert.ok(field.buy('water'));field.choose(0);
  const trace=run(sc,.1,()=>({talk:true,camYaw:0}));
  assert.equal(trace.flatMap(q=>q.world || []).filter(e=>e.type==='used' && e.item==='water-scroll').length,1);
  assert.equal(count(),0);assert.ok(field.cooldown>0);
  run(sc,3.2);field.open(false);field.choose(0);
  assert.equal(field.armed,null);assert.equal(count(),0);
});

test('买不起、卖完、错误配置都不能免费施放，搬运物不依赖商店',t=>{
  const {world,field}=play(t,{...yard,start:{...yard.start,gold:41}});
  for(let i=0;i<20;i++)assert.ok(field.buy('water'));
  assert.equal(world.state.wallet.gold,1);
  assert.equal(field.buy('ice'),false);
  assert.equal(world.bag.count('ice-scroll'),0);
  assert.equal(world.state.wallet.gold,1);
  world.state.wallet.gold=8;
  assert.equal(field.buy('water'),false);
  assert.equal(world.state.wallet.gold,8);
  assert.equal(world.bag.count('water-scroll'),20);
  const cfg=structuredClone(camp.field);
  assert.throws(()=>checkField(cfg,camp.items,[]),/商人/);
  cfg.scrolls.fire=cfg.scrolls.ice;
  assert.throws(()=>checkField(cfg,camp.items),/卷轴/);
  const simple=structuredClone(yard);
  delete simple.field.scrolls; delete simple.modes;
  const other=play(t,simple);other.field.open(true);
  assert.ok(other.field.choice().options.length && other.field.choice().options.every(o=>o.cargo));
  assert.equal(other.field.buy('water'),false);
  other.modes.set('top');assert.equal(other.modes.setAssist(true),false);
});

test('俯视连续转向不漂移，俯仰不反转、距离不突变，转动后按屏幕方向平移',()=>{
  const v=createTopView(),focus=[3,5,1];
  v.start(focus,0);
  const radius=()=>Math.hypot(...v.where().pos.map((n,i)=>n-focus[i]));
  const r=radius();
  for(let i=0;i<15;i++)v.step(.01,{turn:[.045,-.03]});
  assert.ok(Math.abs(v.yaw-.675)<1e-6 && v.pitch>35 && v.pitch<37);
  assert.deepEqual(v.where().look,focus);assert.ok(Math.abs(radius()-r)<1e-6);
  v.step(0,{turn:[4*Math.PI,3]});assert.equal(v.pitch,88);
  v.step(0,{turn:[0,-3]});assert.equal(v.pitch,22);
  v.step(.1,{pan:[0,1]});assert.ok(v.focus[0]>3 && v.focus[2]>1);
  v.start(focus,0);assert.equal(v.pitch,62);
  assert.ok(checkModes({assist:'yes'}).length);
});

for(const ranged of [false,true])test('俯视守卫使用'+(ranged?'已装备的弩瞄准、发射、装填':'剑绕过石块迎击')+'，不使用背包，回到身体立即交还',t=>{
  const {sc,world,field,modes,waves,cb,ch,line}=play(t);
  if(ranged)assert.ok(world.equip.put('bow'));
  assert.equal(modes.setAssist(true),false);
  modes.set('top');
  const start=[...ch.feet];
  assert.ok(field.buy('thunder'));
  const gold=world.state.wallet.gold;
  assert.ok(waves.call());
  run(sc,3,()=>({attack:true,move:[-1,0]}));
  assert.deepEqual(modes.body({attack:true}).move,[0,0]);
  assert.ok(Math.hypot(ch.feet[0]-start[0],ch.feet[2]-start[2])<.15);
  assert.ok(modes.setAssist(true));
  const trace=run(sc,5,()=>({attack:true,move:[-1,0],talk:true,power:true,camYaw:-2}));
  const events=trace.flatMap(q=>q.events).filter(e=>e.by==='hero');
  assert.ok(events.some(e=>e.type==='hit' && e.dmg>0 && e.to!=='flake' && e.to!=='target'));
  if(ranged)assert.ok(events.some(e=>e.type==='shoot'));
  else assert.ok(trace.some(q=>q.feet[2]>5 && Math.abs(q.feet[0])>.5));
  assert.ok(!line.lost && world.state.wallet.gold>=gold);
  assert.equal(world.bag.count('thunder-scroll'),1);
  assert.equal(field.cooldown,0);assert.equal(field.held,null);
  modes.setAssist(false);assert.equal(modes.body({attack:true}).attack,undefined);
  modes.setAssist(true);modes.set('body');
  const manual={move:[.2,.5]};
  assert.equal(modes.body(manual),manual);assert.equal(modes.assist,false);
  assert.equal(cb.hero.buf.attack,0);assert.notEqual(cb.hero.act?.kind,'aim');
  modes.set('top');assert.ok(!modes.assist);
});

test('营地外只防身，不打靶、不碰休息的野生伙伴，敌人消失后回到委托处',t=>{
  const spec=structuredClone(yard);
  spec.spawn=[-18,0,8];
  spec.pieces.find(p=>p.id==='flake').at=[-17,0,6];
  spec.pieces.push({kind:'foe',id:'attacker',type:'dog',at:[-13,0,8],ground:true});
  const {sc,ch,cb,modes}=play(t,spec);
  const start=[...ch.feet];
  modes.set('top');modes.setAssist(true);
  const events=run(sc,8).flatMap(q=>q.events);
  const hits=events.filter(e=>e.type==='hit' && e.by==='hero');
  assert.deepEqual([...new Set(hits.map(e=>e.to))],['attacker']);
  assert.ok(cb.foes.find(f=>f.id==='flake').asleep);
  assert.ok(Math.hypot(ch.feet[0]-start[0],ch.feet[2]-start[2])<1.2);
});
