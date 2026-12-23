import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { Group, Matrix4 } from 'three';
import { advance, contact, shotVelocity } from '../src/act/ballistics.js';
import { arrowView } from '../src/act/arrow-view.js';
import { makeScene, run } from '../src/act/sim.js';
import { sceneGaps } from '../scripts/scene-review.mjs';
await R.init();

const shot = () => ({ id:1, from:{id:'archer',side:'foe'}, pos:[0,1,0], vel:[0,0,80],
  spec:{grav:16,bolt:true}, t:0, stuck:-1 });
const free = () => null;
test('箭头走低弧，定速、变步长、高差和提前量相容。离弦后不追踪',()=>{
  const target=[0,2,12], o=[0,1,0];
  const v=shotVelocity(o,target,20,22,[3,0,0]);
  const time=12/v[2];
  assert.ok(Math.abs(Math.hypot(...v)-20)<1e-6);
  const a={...shot(),vel:v,spec:{grav:22}};
  target[0]=-10;
  advance(a,time/2,free,[],[],null,null);
  assert.ok(a.pos[1]>2.3 && a.pos[0]>0);
  for(let i=0;i<37;i++) advance(a,time/74,free,[],[],null,null);
  assert.ok(Math.abs(a.pos[0]-3*time)<.002 && Math.abs(a.pos[1]-2)<1e-6);
  assert.ok(a.vel[1]<0);
  assert.ok(shotVelocity(o,[1,2,70],19,22).every(Number.isFinite));
  assert.deepEqual(shotVelocity(o,[0,1,10],50),[0,0,50]);
});

test('高速穿过窄目标也要按先后碰撞，墙遮挡，闪避让箭继续，插地不再结算',()=>{
  assert.equal(contact([0,4,0],[0,-8,0],[0,0,0],1,2),.25);
  const target=(z,id)=>({id,ch:{feet:[0,0,z],T:{radius:.06,height:1.5}}});
  const near=target(.61,'near'), far=target(2.2,'far');
  for(const mode of ['wall','cover','dodge','body']){
    const a=shot(),hits=[];
    const ray=(p,d,l)=>mode==='wall' && p[2]<.36 && l>.36 ? {dist:.36} : null;
    const props=mode!=='cover'?[]:[{at:[0,0,.31],radius:.05,height:2,hit:()=>hits.push('cover')}];
    const fly=()=>advance(a,.1,ray,props,[far,near],(f,ar)=>!ar.passed?.has(f),
      (_,f)=>{hits.push(f.id);return f===near && mode==='dodge'?'dodge':'hit';});
    fly();fly();
    assert.deepEqual(hits,{wall:[],cover:['cover'],dodge:['near','far'],body:['near']}[mode]);
    if(!a.done)assert.ok(a.stuck===0 && a.pos[2]<.4);
  }
});

test('连弩发射先不扣血。墙、落点和命中事件都走同一段真实飞行', t=>{
  for(const blocked of [false,true]){
    const s={name:'靶场',spawn:[4,0,-2],start:{gold:10},
      line:{guard:{name:'营火',at:[0,-8],hp:12},lanes:[{id:'line',path:[[0,12],[0,-5]]}],
        builds:[{id:'bow',name:'弩',hp:5,cost:2,shoots:{every:4,r:12,dmg:3,speed:18,grav:23}}]},
      pieces:[{kind:'box',at:[0,-1,0],size:[40,1,40]},
        {kind:'post',id:'stand',at:[0,0,0]},{kind:'foe',id:'target',type:'dummy',at:[0,0,10]},
        ...(blocked?[{kind:'box',at:[0,0,4],size:[7,6,.15]}]:[])]};
    const sc=makeScene(R,s,{combat:true});t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
    const line=sc.mods.find(m=>m.id==='line'), f=sc.cb.foes[0];
    run(sc,.12);
    const hp=f.hp;
    assert.ok(line.build('stand','bow'));
    const start=run(sc,.16), ar=sc.cb.arrows[0];
    assert.equal(f.hp,hp);
    assert.ok(ar.pos[1]>1.8 && ar.pos[2]>1);
    const fire=start.flatMap(x=>x.events).find(e=>e.type==='shoot');
    assert.equal(fire.projectile,ar.id);
    const end=run(sc,.7), hits=end.flatMap(x=>x.mods).filter(e=>e.type==='shot');
    assert.equal(f.hp,hp-(blocked?0:3));
    if(blocked) {assert.ok(ar.stuck>=0 && ar.pos[2]<4.1);assert.equal(hits.length,0);}
    else {assert.equal(hits.length,1);assert.equal(hits[0].projectile,fire.projectile);assert.ok(hits[0].elapsed>.4);}
  }
});

test('同屏箭共用网格，箭尖停在碰撞坐标，俯视不会画到敌人身上',()=>{
  const scene=new Group(),paint=arrowView(scene,()=>0),a=shot();
  paint(Array(24).fill(a),true);
  assert.equal(scene.children.length,2);
  const m=new Matrix4(),shafts=scene.children[0];
  assert.equal(shafts.count,24);
  shafts.getMatrixAt(0,m);
  assert.deepEqual(m.elements.slice(12,15),a.pos);
  shafts.geometry.computeBoundingBox();
  assert.ok(shafts.geometry.boundingBox.max.z<.001 && shafts.geometry.boundingBox.min.z> -1.1);
  a.stuck=0;paint([a],false);
  assert.equal(scene.children[1].visible,false);
  paint([],true);assert.ok(scene.children.every(m=>!m.visible));
});

test('开火和接触允许跨帧与拦截，验收拒绝伪造编号、重复命中和零飞行时间',()=>{
  const spec={scene:'defense',work:'a'.repeat(64),runtime:'b'.repeat(64)};
  const events=[
    {key:'build',subject:'tower',frame:1},
    {key:'fire',subject:'tower',target:'back',frame:5,projectile:7},
    {key:'strike',subject:'tower',target:'front',frame:19,projectile:7,elapsed:.42},
    {key:'hold',subject:'guard',frame:20},
  ];
  const gaps=()=>sceneGaps(spec,{...spec,outcome:'held',next:'整备',events,
    rendered:events.map((e,seq)=>({...e,seq,fx:['raise','tracer','flare','sunrise'][seq]}))});
  assert.deepEqual(gaps(),[]);
  events[2].elapsed=0;assert.ok(gaps().length);
  events[2].elapsed=.42;events[2].projectile=6;assert.ok(gaps().length);
  events[2].projectile=7;events.splice(3,0,events[2]);
  assert.ok(gaps().some(s=>s.includes('同一发箭')));
});
