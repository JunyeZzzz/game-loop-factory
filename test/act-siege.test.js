import test from 'node:test';
import assert from 'node:assert/strict';
import {createSiege} from '../src/act/siege.js';
import {advance,shotVelocity} from '../src/act/ballistics.js';
import {checkLine} from '../src/act/mods/line.js';
import {tailorFor} from '../src/act/resident-art.js';
import {squadGear} from '../src/act/watch-fight.js';
import {Group} from 'three';

function formation(){
  const walkers=['leader','rear'].map(id=>({id,lane:{path:[]},hp:10,def:{speed:4},ch:{feet:[0,0,0],T:{height:1.4,radius:.3}}}));
  const level={foes:walkers.map(f=>({id:f.id,lane:'path',wave:1,from:'hill'}))};
  const hero={hp:10,ch:{feet:[10,0,-20]}};
  const guard={at:[0,0,15],hp:30};
  const tower={id:'turret',hp:20,collider:{},at:[0,0,9],def:{shoots:{},foot:.6,solid:1.56}};
  const wall={id:'wall',hp:20,collider:{},at:[0,0,7],def:{span:[2.2,.7],solid:1.3},yaw:0};
  const events=[],buildings=[tower,wall];
  let arrow;
  const combat={hero,time:1,launch({from,origin,point,spec}){
    return arrow={id:123,from,pos:origin,vel:shotVelocity(origin,point,spec.speed,spec.grav),spec,stuck:-1};
  }};
  const siege=createSiege({cfg:{range:12,interval:2.2,damage:4},walkers,level,combat,guard,
    put:()=>buildings,events,hurt:(t,d)=>t.hp-=d});
  const [,rear]=walkers;
  const act=()=>siege.act(rear,1/60,v=>({move:v}),4,20);
  for(let i=0;i<39;i++)act();
  assert.equal(events[0]?.to,'turret');
  assert.equal(tower.hp,20);assert.equal(wall.hp,20);
  const targets=[tower,wall].map(t=>({...t,radius:t.def.foot,height:t.def.solid,span:t.def.span}));
  const fly=beforeStep=>{advance(arrow,1,()=>null,targets,[]);beforeStep?.();siege.step();};
  return {events,wall,tower,targets,act,fly,walkers,buildings,combat};
}

test('同一支弩箭瞄塔，先撞到墙只扣墙的血。墙矮于弹道才会命中塔',()=>{
  const a=formation();
  a.fly();
  assert.equal(a.wall.hp,16);
  assert.equal(a.tower.hp,20);
  assert.deepEqual(a.events.map(e=>[e.type,e.to,e.projectile]),[['salvo','turret',123],['siege-hit','wall',123]]);
  const b=formation();
  b.targets[1].height=.25;
  b.fly();
  assert.equal(b.wall.hp,20);
  assert.equal(b.tower.hp,16);
});

test('阻挡物先截箭，弩手要换射位。打掉后同坐标新建的塔不承受上一座的伤害',()=>{
  const a=formation();
  a.targets.push({id:'stone',at:[0,0,4],radius:.5,height:3});
  a.fly();
  assert.equal(a.events.length,1);
  assert.ok(Math.hypot(...a.act().move)>1);
  const b=formation();
  const replacement={...b.wall,collider:{}};
  b.fly(()=>{b.wall.collider=null;b.buildings[1]=replacement;});
  assert.equal(b.tower.hp,20);assert.equal(b.wall.hp,20);assert.equal(replacement.hp,20);
  assert.equal(b.events.length,1);
});

test('旗手和弩手换岗时复用身体，读新身份和拉弦进度。阵亡时不留旗',()=>{
  const {walkers}=formation();
  const actor={m:{root:new Group()},body:{},f:walkers[0]};
  const update=squadGear(actor);
  update(false);
  const [mesh]=actor.m.root.children;
  const pennant=mesh.geometry;
  actor.f=walkers[1];actor.f.siegeDraw=.75;
  update(false);
  assert.notEqual(mesh.geometry,pennant);assert.ok(mesh.material.emissive.r>.5);
  actor.f.hp=0;update(false);
  assert.equal(mesh.visible,false);
  assert.ok(checkLine({squad:{range:8,interval:0,damage:4}}).some(s=>s.includes('编队')));
});

test('同一画风的五种职业有不同头部轮廓，切换画风保留职业并复用对应骨骼',()=>{
  const jobs=['ranger','keeper','smith','driver','trader'];
  for(const art of ['cel','ink','pixel','retro',undefined]){
    const geometry=jobs.map(job=>{
      const tailor=tailorFor(job),head=tailor('Head',art);
      assert.equal(head,tailor('Head',art));
      assert.equal(tailor('hand_l',art),null);
      for(const b of ['Head','neck_01','spine_03','spine_01','upperarm_l','lowerarm_r']){
        const {position,color}=tailor(b,art).attributes;
        assert.equal(position.count,color.count);
        assert.ok(position.array.every(Number.isFinite));
      }
      return head.attributes.position.array.join(',');
    });
    assert.equal(new Set(geometry).size,5);
  }
  assert.equal(tailorFor('visitor'),null);
});

test('两次换角度仍被山脊截箭，向工事靠近一段后才允许重新拉弦',()=>{
  const a=formation();
  a.targets.push({id:'ridge',at:[0,0,4],radius:.5,height:3});
  a.fly();
  assert.ok(Math.abs(a.act().move[0])>0);
  a.combat.time+=4;
  for(let i=0;i<39;i++)a.act();
  a.fly();
  assert.equal(a.events.length,2);
  assert.equal(a.tower.hp,20);
  a.combat.time+=5;
  for(let i=0;i<60;i++)assert.deepEqual(a.act().move,[0,9]);
  assert.equal(a.events.length,2);
  a.walkers[1].ch.feet=[0,0,4.8];
  for(let i=0;i<39;i++)a.act();
  assert.equal(a.events.length,3);
});

test('骑兵必须实际助跑，正面第一堵墙会止冲并保护后面的塔',()=>{
  const rider={id:'r',def:{rank:'rider',speed:4},hp:10,lane:{path:[]},li:1,
    ch:{feet:[0,0,10],T:{radius:.56}}};
  const wall={id:'w',hp:19,collider:{},def:{foot:.5},at:[0,0,6]};
  const tower={...wall,id:'t',at:[0,0,4]};
  const guard={at:[0,0,0],hp:33};
  const events=[],combat={time:0,hero:{hp:0},allies:[],phys:{ray(p,d,r){
    assert.ok(p[2]<9 && d[2]<-.98 && r<1.2);
    return {tag:'fort',id:wall.id};
  }}};
  const s=createSiege({cfg:{charge:{speed:12,impact:7,windup:.5,every:6,range:15}},
    walkers:[rider],combat,guard,level:{foes:[rider]},events,put:()=>[tower,wall],hurt:(t,d)=>t.hp-=d});
  const step=()=>s.act(rider,.05,()=>{},4,30);
  step();assert.ok(rider.charge);
  for(let n=0;n<10;n++)step();
  assert.equal(wall.hp,19);
  for(let n=0;n<5 && rider.charge;n++){rider.ch.feet[2]-=.6;step();}
  assert.equal(rider.charge,null);assert.equal(wall.hp,12);assert.equal(tower.hp,19);
  assert.equal(events.filter(e=>e.type==='charge-impact').length,1);
});
