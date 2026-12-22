import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { PerspectiveCamera, Vector3, Group } from 'three';
import { workshop } from '../scripts/daybreak.mjs';
import { twilight } from '../scripts/twilight.mjs';
import { buildLevel } from '../src/act/level.js';
import { createCharacter } from '../src/act/controller.js';
import { createPhysics } from '../src/act/physics.js';
import { bodiesOf, checkBodies } from '../src/act/bodies.js';
import { nextRun } from '../src/act/world.js';
import { makeScene, run } from '../src/act/sim.js';
import { cleanMeta } from '../src/act/save.js';
import { createHealthBar } from '../src/act/healthbar.js';
import { campArt, watchTower } from '../src/act/camp-art.js';

await R.init();
const spec=twilight(workshop());
const close=sc=>{sc.cb.nav.dispose();sc.phys.world.free();};
const mod=(sc,id)=>sc.mods.find(m=>m.id===id);
const use=sc=>run(sc,.1,t=>({talk:t<.025}));

test('三夜各自等玩家开战。走完三夜进尾声，存读后留守设施仍在',async t=>{
  const builds=[
    [['post1','turret'],['post6','ballista']],
    [['post3','ballista'],['post2','ballista'],['watch-0','turret']],
    [['watch-2','ballista'],['watch-3','ballista']]
  ];
  let meta;
  for(let i=0;i<=3;i++) {
    const sc=makeScene(R,spec,{combat:true,meta});
    try {
      const w=mod(sc,'waves'), l=mod(sc,'line');
      run(sc,.18);
      assert.equal(sc.level.cycle,i);
      assert.equal(w.hour,'day');
      assert.equal(w.waitingForCall(),true);
      assert.equal(w.readout().wave,0);
      if(i)assert.ok(l.readout().put.length>=2);
      if(i===3){
        assert.match(w.chips()[0].text,/自由守夜/);
        assert.ok(sc.level.spots.some(p=>p.id==='caravan-gift'));
        break;
      }
      assert.deepEqual([...w.incoming],i===1?['road3']:i===2?['road1','road2']:['road1']);
      assert.equal(sc.cb.foes.some(f=>f.type==='monarch'),i===2);
      // Replay the exact same day-three checkpoint with only the
      // response to the shield changed. Earlier games keep plain armour.
      if(i===2) {
        for(const plan of ['只放弩','草灵','挥剑']) await t.test(plan,()=>{
          const branch=makeScene(R,spec,{combat:true,meta:structuredClone(meta)});
          try {
            run(branch,.18);
            lastNight(branch,builds[i],plan);
          } finally {close(branch);}
        });
        lastNight(sc,builds[i],'火油');
      } else {
        for(const [slot,id] of builds[i])assert.ok(l.build(slot,id),slot);
        assert.ok(w.call());
        for(let j=0;j<150 && !l.lost && !w.held;j++)run(sc,1);
      }
      assert.equal(w.held,true,'night '+(i+1));
      assert.equal(w.hour,'dawn');
      assert.equal(w.readout().wave,3);
      const saved=nextRun(sc.world.meta(),spec,{rest:true}).meta;
      meta=cleanMeta(JSON.parse(JSON.stringify(saved)),{items:sc.world.items}).meta;
    } finally {close(sc);}
  }
  assert.equal(workshop().waves.watch.chapters,undefined);
  assert.equal(workshop().foeKinds.monarch.rage.arrowWard,undefined);
});

function lastNight(sc,sites,plan){
  const king=sc.cb.foes.find(f=>f.type==='monarch');
  const w=mod(sc,'waves'),l=mod(sc,'line');
  for (const [slot,id] of sites)assert.ok(l.build(slot,id));
  assert.equal(l.readout().put.length,7);
  if(plan==='草灵')mod(sc,'pets').adopt('sprig');
  assert.ok(w.call());
  const swing=()=>{
    if(plan!=='挥剑'||king.dormant||king.ch.feet[2]>20)return {};
    const dx=king.ch.feet[0]-sc.ch.feet[0],dz=king.ch.feet[2]-sc.ch.feet[2],d=Math.hypot(dx,dz);
    return {move:d>1.75?[dx/d,dz/d]:[0,0],attack:d<2.5,lock:d<5&&!sc.cb.lock,sprint:true};
  };
  const breaks=[];
  let blocked=0,oil;
  for(let i=0;i<500 && !w.held && !l.lost;i++){
    for(const {events,mods} of run(sc,.2,swing)){
      breaks.push(...events.filter(e=>e.type==='wardBreak').map(e=>e.by));
      blocked+=mods.filter(e=>e.type==='bounced' && e.ward).length;
    }
    if(plan==='火油' && blocked && !oil) {
      const x=-1.4,z=4.05;
      oil=l.buildAt([x,sc.level.groundAt(x,z),z],'oil');
      assert.ok(oil);
    }
  }
  if(plan==='只放弩'){
    assert.ok(blocked && king.arrowWard && king.hp>0);
    assert.equal(l.lost,true);
    assert.deepEqual(breaks,[]);
  } else {
    assert.equal(w.held,true,plan);
    assert.deepEqual(breaks,[plan==='草灵'?'ally:sprig':plan==='挥剑'?'hero':oil.id]);
  }
}

test('侧面开晶矿箱也能收到金币。镇上能预览伙伴，返程面向营火，只付一次车费',()=>{
  const sc=makeScene(R,spec,{combat:true});
  try {
    const shop=mod(sc,'people'),things=mod(sc,'things');
    run(sc,.18);
    const wallet=sc.world.state.wallet;
    const before=wallet.gold;
    assert.equal(sc.world.state.crew.roster.length,0);
    use(sc);shop.choose(0);run(sc,.2);
    run(sc,2.8,()=>({move:[0,1]}));
    use(sc);
    assert.deepEqual(shop.choice().options.map(o=>o.model),['ally:sprig','ally:agate']);
    shop.choose(0);
    shop.extra().press();run(sc,.18);
    assert.equal(wallet.gold,before-8-18);
    assert.ok(Math.cos(sc.ch.yaw-Math.atan2(-sc.ch.feet[0],-sc.ch.feet[2]))>.95);
    const chest=sc.level.spots.find(p=>p.id==='cache-3');
    const [x,y,z]=chest.at;
    sc.ch.teleport([x+1.25,y,z],0);
    run(sc,.12); use(sc);
    assert.ok(things.readout().opened.includes(chest.id));
    assert.equal(wallet.gold,before-8-18+25);
    assert.equal(things.shapes().some(p=>p.id.startsWith('cache-3-d')),false);
  } finally {close(sc);}
});

test('近身血条限制屏幕宽度，弩臂围绕同一根轴转，模型卸载可重访',()=>{
  const level=buildLevel(spec);
  assert.deepEqual(checkBodies(bodiesOf(level.bodies)),[]);
  const cam=new PerspectiveCamera(62,1,.05,900);
  const bar=createHealthBar({ch:{T:{height:1.2}},hp:3,hpMax:5,aware:true,side:'ally'},0,88);
  bar.update(new Vector3(0,0,-1),cam,{width:800,height:800},1);
  assert.ok(bar.mesh.scale.x*400*cam.projectionMatrix.elements[5]<=88.01);
  const bow=watchTower(spec.line.builds[0].parts);
  assert.equal(bow.aims.length,1);
  assert.equal(bow.root.children.length,2);
  const entry={root:new Group(),replacements:new Set()};
  const frame=campArt(entry,level,spec.presentation.trails);
  const look=(x,z,dt)=>frame(new Vector3(x,4,z),dt,[x,2,z],false);
  look(0,0,.1);
  const count=entry.root.children.length;
  assert.ok(count>0);
  const cart=level.solids.find(o=>o.id===spec.presentation.trails.freight);
  assert.ok(entry.root.children.some(mesh=>mesh.position.equals(new Vector3(...cart.at))));
  assert.equal(level.spots.some(p=>p.id==='caravan-gift'),false);
  const far=()=>look(117,0,.1);
  far();
  assert.ok(entry.root.children.every(o=>!o.visible));
  for(let t=0;t<155;t++)far();
  assert.equal(entry.root.children.filter(o=>o.isMesh).length,0);
  look(0,0,.1);
  assert.equal(entry.root.children.length,count);
});

test('从车夫和营火沿引路走到十处地点。直奔林地和白果林时别撞到低树冠',()=>{
  // Only permanent obstructions here. NPCs, combat and a player's own
  // placements are checked separately in the live game.
  const level=buildLevel(spec), phys=createPhysics(R,level);
  const hero=createCharacter(phys,{pos:level.spawn,yaw:level.spawnYaw});
  try {
    for(const start of [level.spawn,[0,level.groundAt(0,0),0]]) {
      for(const [name,x,z,,,via=[]] of level.waves.watch.places) {
        hero.teleport(start,0);
        const path=[...via,[x,z]];
        const distance=([a,b])=>Math.hypot(hero.feet[0]-a,hero.feet[2]-b);
        let i=path.reduce((best,p,j)=>distance(p)<distance(path[best])?j:best,0);
        for(let step=0;step<1200 && i<path.length;step++){
          const d=distance(path[i]);
          if(d<(i===path.length-1?1.8:2.3)){i++;continue;}
          const [a,b]=path[i];
          phys.step(1/60);
          hero.step({move:[(a-hero.feet[0])/d,(b-hero.feet[2])/d],sprint:true},1/60);
        }
        assert.equal(i,path.length,`${name} 从 ${start} 出发，停在 ${hero.feet}`);
      }
    }
  } finally {phys.world.free();}
});

test('失守说明回到清晨，营火熄灭不会点亮守灯或解锁商队',()=>{
  const sc=makeScene(R,spec,{combat:true});
  try {
    const w=mod(sc,'waves'), l=mod(sc,'line');
    run(sc,.2);
    assert.ok(w.call());
    for(let i=0;i<70 && !l.lost;i++) run(sc,.5);
    assert.equal(l.next()?.why,'lost');
    assert.match(l.next().say,/营火.*清晨.*布防/);
    assert.equal(w.held,false);
    assert.equal(sc.plays.canSave,false);
    assert.equal(sc.world.state.stats.cycle || 0,0);
    assert.ok(!sc.level.spots.some(p=>p.id==='caravan-gift'));
  } finally {close(sc);}
});
