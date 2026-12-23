import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {makeScene,run} from '../src/act/sim.js';
import {fAction} from '../src/act/mods/index.js';
import {buildLevel} from '../src/act/level.js';
import {createIndustry} from '../src/act/industry.js';
import {createWorld,nextRun} from '../src/act/world.js';
import {playtest} from '../src/act/playtest.js';
import {twilight} from '../scripts/twilight.mjs';
import {workshop} from '../scripts/daybreak.mjs';

await R.init();
const spec=twilight(workshop());
function field(t,at) {
  const sc=makeScene(R,spec,{combat:true,at});
  t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
  run(sc,.25);
  const mod=id=>sc.mods.find(m=>m.id===id);
  const ground=(x,z)=>[x,sc.level.groundAt(x,z),z];
  const line=mod('line');
  return {sc,line,town:line.industry,ground,waves:mod('waves'),pets:mod('pets')};
}

test('营建与布防共用朝向、占地、钱袋和拆迁。无效摆放或取消不扣钱，建筑离开后不能继续生产',t=>{
  const {line,town,ground,waves}=field(t);
  assert.ok(town.open);
  const start=town.stock.gold;
  assert.ok(town.locate('garden'));
  assert.ok(!line.ground(ground(25,0)).ok);
  assert.ok(!line.buildAt(ground(25,0),'garden'));
  line.order('cancel');
  assert.equal(town.stock.gold,start);
  assert.ok(town.locate('garden'));
  line.order('turn');
  const plot=line.ground(ground(5,-4));
  assert.equal(plot.ok,true);
  line.order('land',plot);
  assert.equal(line.moving,null);
  const garden=town.sites[0].t;
  assert.equal(garden.yaw,Math.PI/4);
  assert.equal(town.stock.gold,start-garden.base.cost);
  assert.ok(!line.buildAt(garden.at,'turret'));
  assert.ok(!line.buildAt(ground(-6,-5),'garden'));
  assert.ok(!town.locate('garden'));
  assert.equal(town.upgrade('garden'),undefined);
  assert.equal(town.work('garden',0),undefined);
  assert.equal(town.bag.count('berry'),3);
  assert.equal(line.remove(garden.id),true);
  assert.equal(town.work('garden',0),'请先建造');
  assert.ok(line.buildAt(ground(-6,-5),'mill'));
  assert.ok(waves.call());
  assert.equal(town.open,false);
  assert.equal(town.work('mill',0),'战斗中');
  assert.equal(town.ship(0),'战斗中');
});

test('走近工场，互动键只访问眼前这座一次，不弹布防菜单',t=>{
  const {sc,line,ground}=field(t,[6.85,2.22,-4]);
  assert.ok(line.buildAt(ground(5,-4),'garden'));
  assert.equal(fAction(sc.mods),'经营星莓圃');
  run(sc,.1,()=>({talk:true}));
  assert.equal(line.visitSite(),'garden');
  assert.equal(line.visitSite(),null);
  assert.equal(line.choice(),null);
});

function economy(){
  const plan=spec.line.camp, world=createWorld({items:spec.items,place:spec.name});
  world.state.wallet.gold=25;
  let waves=0;
  const params={plan,world,placed:()=>plan.builds.map(base=>({base,lv:0})),resting:()=>true,cleared:()=>waves};
  return {world,params,town:createIndustry(params),clear(){waves++;}};
}

test('工班按波补充。交货和制药扣同一份货，当天重进不重复领，次日换单并保留常客',()=>{
  const {world,town,params,clear}=economy();
  assert.equal(town.work('apothecary',0),'缺原料');
  assert.equal(town.stock.shifts,4);
  for(const id of ['garden','mill','garden','apothecary'])assert.equal(town.work(id,0),undefined);
  assert.equal(town.bag.count('tonic'),2);
  assert.equal(town.work('garden',0),'工班用完');
  const cash=town.stock.gold;
  assert.equal(town.ship(0),undefined);
  assert.equal(town.ship(0),'已交货');
  assert.equal(town.ship(2),'缺货');
  assert.equal(town.ship(1),undefined);
  assert.equal(town.stock.gold,cash+21);
  assert.equal(town.stock.shifts,1);
  clear();
  const again=createIndustry(params);
  assert.equal(again.stock.shifts,2);
  assert.equal(again.ship(1),'已交货');
  const meta=nextRun(world.meta(),spec,{rest:true}).meta;
  const other=createWorld({meta,items:spec.items,place:spec.name});
  const tomorrow=createIndustry({...params,world:other,cleared:()=>0});
  assert.equal(tomorrow.stock.shifts,5);
  assert.equal(tomorrow.stock.traded,2);
  assert.notEqual(tomorrow.orders[0].name,town.orders[0].name);
  assert.equal(tomorrow.orders[0].why,null);
});

test('背包满时不会丢原料或金币。扣完材料空出一格时可交付，卷轴要同时付钱',()=>{
  const {town,world}=economy(),{bag}=town;
  bag.give('amber',2);
  while(bag.free())assert.ok(bag.give('berry',99));
  const before=town.stock;
  assert.equal(town.work('scribe',0),'背包已满');
  assert.deepEqual(town.stock,before);
  assert.equal(bag.count('amber'),2);
  bag.take('amber',1);
  world.state.wallet.gold=0;
  assert.equal(town.work('scribe',0),'金币不足');
  world.state.wallet.gold=4;
  assert.equal(town.work('scribe',0),undefined);
  assert.equal(bag.count('amber'),0);
  assert.equal(bag.count('fire-scroll'),3);
  assert.equal(town.stock.gold,0);
});

test('坏配方与重名图纸在载入时指出，没配经营的作品沿用原布防',()=>{
  const broken=structuredClone(spec);
  broken.line.camp.builds[0].recipes[0].make=['unknown',1];
  assert.throws(()=>buildLevel(broken),/原料/);
  broken.line.camp.builds[0].id='turret';
  assert.throws(()=>buildLevel(broken),/重名/);
  delete broken.line.camp;
  assert.ok(!buildLevel(broken).line.camp);
});

test('只有第一次使用测试开关才隔离存档。推进、重写、删除都不污染原进度',()=>{
  const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const session=playtest(storage);
  session.store.setItem('camp','day1');
  assert.equal(data.get('camp'),'day1');
  session.enter();
  assert.equal(session.store.getItem('camp'),'day1');
  session.store.setItem('camp','day2');
  assert.equal(session.store.getItem('camp'),'day2');
  session.store.removeItem('camp');
  assert.equal(session.store.getItem('camp'),null);
  assert.equal(playtest(storage).store.getItem('camp'),'day1');
});

test('主角和伙伴的测试保护可独立开关',t=>{
  const {sc,pets}=field(t);
  pets.adopt('sprig');run(sc,.25);
  const cb=sc.cb,friend=pets.actor('sprig');
  const hit=f=>cb.strike(f.id,{dmg:2,poise:1,knock:0},[0,1,1],'test');
  const hp=cb.hero.hp,allyHp=friend.hp;
  cb.testing={hero:true,party:true};
  assert.equal(hit(cb.hero),'dodge');assert.equal(hit(friend),'dodge');
  assert.equal(cb.hero.hp,hp);assert.equal(friend.hp,allyHp);
  cb.testing.hero=false;
  hit(cb.hero);assert.ok(cb.hero.hp<hp);
  assert.equal(hit(friend),'dodge');
  cb.testing.party=false;
  hit(friend);assert.ok(friend.hp<allyHp);
});
