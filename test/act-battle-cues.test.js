import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {advance} from '../src/act/ballistics.js';
import {flightTail,observeBattle} from '../src/act/battle-cues.js';
import {createEffects} from '../src/act/cue-effects.js';
import {addModMeshes} from '../src/act/modview.js';
import {createSurfaces} from '../src/act/surfaces.js';
import {actorsForMap,threatGuide} from '../src/act/mapview.js';

test('只取实际飞过的一小段抛物线，离弦前、卡住、命中后都不画',()=>{
  const pos=[1,1.8,2];
  const ar={pos:[...pos],vel:[-13,4,12],from:{side:'world'},spec:{grav:20,bolt:true},stuck:-1,t:0};
  assert.equal(flightTail(ar),null);
  const tick=t=>{advance(ar,t,()=>null,[],[]);ar.t+=t;};
  tick(.05);
  const [tail,,head]=flightTail(ar);
  assert.ok(tail.every((v,i)=>Math.abs(v-pos[i])<1e-6));
  assert.deepEqual(head,ar.pos);
  tick(.47);
  const [end,middle,tip]=flightTail(ar);
  assert.ok(middle[1]>end[1]*.55+tip[1]*.45);
  assert.ok(Math.hypot(...end.map((v,i)=>tip[i]-v))<3.45);
  ar.stuck=0;
  assert.equal(flightTail(ar),null);
  ar.stuck=-1;ar.done=true;
  assert.equal(flightTail(ar),null);
});

test('每次落雷只沿接触的水面逐段传导，干地、隔层和融冰后的旧电光不会串线',()=>{
  const events=[];
  const surfaces=createSurfaces({tell:(text,at,e)=>events.push(e),react:{},release:()=>{}});
  for(const at of [[0,0,0],[2.7,0,0],[5.4,0,0],[9,0,0],[5.4,3,0]])
    surfaces.apply('water',at,1.6);
  surfaces.apply('thunder',[0,0,0]);
  const patches=events.at(-1).patches;
  assert.deepEqual(patches.map(p=>p.via?.[0]),[undefined,0,2.7]);
  assert.deepEqual(surfaces.pools.filter(p=>p.charge).map(p=>p.root),[true,false,false]);
  surfaces.apply('ice',[0,0,0]);
  assert.ok(!surfaces.pools.some(p=>p.charge));
  surfaces.apply('fire',[0,0,0]);
  assert.ok(surfaces.pools.every(p=>p.kind==='water' && !p.charge));
});

test('脚印需要可见地面单位在障碍旁走动，停下或跨区不补线',()=>{
  const f={id:'walker',ch:{feet:[1,0,1],grounded:true}};
  const line={id:'line',eachWalker:fn=>fn(f)};
  let near=false;
  const field={id:'field',nearCargo:()=>near};
  const track=[];
  const step=observeBattle({cb:{events:[]},mods:[line,field]},(key,id,at)=>track.push([key,id,...at]));
  const go=x=>{f.ch.feet[0]=x;step();};
  go(0);go(.8);near=true;go(1.6);go(1.6);go(40);
  f.ch.grounded=false;go(41);
  assert.deepEqual(track,[['track','walker',1.6,0,1]]);
});

test('中断啃咬就收回预警，真实伤害和碰壁分别画。重开时清空旧批次',()=>{
  const camera=new T.PerspectiveCamera();
  camera.position.set(0,15,-8);camera.lookAt(0,0,0);
  const scene=new T.Scene(),fx=createEffects(scene,false);
  const at=[1,0,2],target={hp:10,at};
  const actor={hp:4,gnawT:.5,steerOut:{gnaw:target}};
  fx.start({at,actor,site:at,r:2,yaw:0},'gnaw');
  const mesh=scene.children[0];
  fx.frame(camera,.05,null,0);
  assert.ok(mesh.visible);
  actor.steerOut=null;
  fx.frame(camera,.05,null,1);
  assert.equal(mesh.visible,false);
  for(const name of ['breach','chip']){
    fx.start({at,r:1,yaw:.1},name);
    fx.frame(camera,.05,null,2);
    assert.ok(mesh.visible);
    fx.clear();
    fx.frame(camera,.05,null,3);
    assert.equal(mesh.visible,false);
  }
});

test('拥挤时同一目标的火花合并，脚印有上限。减弱动效保留受击，省略箭尾',()=>{
  const camera=new T.PerspectiveCamera(), ar={pos:[0,0,1],from:{side:'world'},spec:{bolt:true},vel:[10,0,0],stuck:-1,t:.1};
  for(const reduced of [true,false]){
    const scene=new T.Scene(),fx=createEffects(scene,reduced),trace={rendered:[]};
    for(let i=0;i<80;i++){
      fx.start({seq:i,target:'wolf',at:[1,0,1]},'flare');
      fx.start({seq:80+i,at:[i,0,2]},'footprint');
    }
    fx.frame(camera,.05,trace,0,[ar],true);
    assert.equal(scene.children.length,1);
    const mesh=scene.children[0];mesh.onAfterRender();
    assert.equal(trace.rendered.filter(e=>e.fx==='flare').length,1);
    assert.equal(trace.rendered.filter(e=>e.fx==='footprint').length,14);
    assert.ok(mesh.geometry.drawRange.count<=24576);
    fx.clear();fx.frame(camera,.05,trace,1,[ar],true);
    assert.equal(mesh.visible,!reduced);
  }
});

test('白模弩臂绕同一轴转动，后坐沿弩身，恢复后不漂移',()=>{
  const s={id:'oak',type:'parts',at:[0,0,0],aim:Math.PI/2,ranged:true,rank:0,flash:.5,parts:[
    {shape:'box',at:[0,1.2,0],role:'aim',size:[.1,.1,1.3]},
    {shape:'box',at:[0,1.3,.47],role:'aim',size:[1.9,.1,.12]}]};
  const scene=new T.Group(),tick=addModMeshes(scene,[{id:'line',shapes:()=>[s]}],null);
  tick([0,0,0]);
  const [rail,limb]=scene.children[0].userData.thing.aims;
  assert.ok(rail.position.x<0 && Math.abs(limb.position.x-rail.position.x-.47)<1e-6);
  assert.ok(Math.abs(limb.position.z)<1e-6);
  s.aim=0;s.flash=0;tick([0,0,0]);
  assert.deepEqual(limb.position.toArray(),s.parts[1].at);
});

test('俯视提示只取屏外威胁，按离守点的距离排序。步行按离主角的距离提示',()=>{
  const actor=(x,state)=>({hp:1,ch:{feet:[x,0,0]},lane:'a',...state});
  const combat={foes:[actor(0,{dormant:true}),actor(1,{obscured:true}),actor(2),actor(4),actor(11),actor(19)],allies:[]};
  const marks=actorsForMap(combat,[18,0,0],f=>f.ch.feet[0]!==2);
  assert.equal(marks.length,3);
  assert.equal(threatGuide(marks).at[0],19);
  const camera={focus:[-6,0,8],inside:p=>p[0]===4};
  const guide=threatGuide(marks,camera,[0,0]);
  assert.equal(guide.at[0],11);
  assert.deepEqual(guide.origin,camera.focus);
  assert.equal(threatGuide(marks,{...camera,inside:()=>true},[0,0]),null);
});
