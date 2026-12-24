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

test('营地支援沿真实来源和受益点投递，普通与减弱动效均能显示，未触发不预画',()=>{
  const line={id:'line',events:[]};
  for(const reduced of [false,true]){
    const camera=new T.PerspectiveCamera();
    camera.position.set(0,6,-4);camera.lookAt(0,0,0);camera.updateMatrixWorld();
    const scene=new T.Scene(),fx=createEffects(scene,reduced),trace={rendered:[]};
    let seq=0;
    const observe=observeBattle({cb:{events:[]},mods:[line]},(key,subject,at,detail)=>{
      fx.start({seq:seq++,subject,at,...detail},key);
    });
    const mesh=scene.children[0];
    line.events.length=0;observe();
    assert.equal(seq,0);
    for(const kind of ['shot','fort','hero','ally'])line.events.push({
      type:'supply',kind,by:'home',to:kind,at:[0,0,3],from:[2,0,0]});
    observe();
    for(let i=0;i<13;i++){fx.frame(camera,.1,trace,i);mesh.onAfterRender();}
    assert.equal(trace.rendered.filter(e=>e.fx==='supply').length,4);
    assert.deepEqual(trace.rendered.map(e=>e.target).sort(),['ally','fort','hero','shot']);
    assert.equal(mesh.visible,false);
  }
});

test('贴近工场时阵位名只跟着可用的圆环，建筑挡住、交战或换夜后都不留下旧名字',()=>{
  const post={id:'post:harbor',type:'post',guide:true,at:[1,0,0]};
  const shapes=[post];
  const tick=addModMeshes(new T.Group(),[{id:'line',shapes:()=>shapes}],null,{trails:true});
  const shown=()=>{tick([0,0,0]);return tick.postVisible('harbor');};
  assert.ok(shown());
  shapes.length=0;
  assert.ok(!shown());
  shapes.push(post);assert.ok(shown());
  post.guide=false;assert.ok(!shown());
  post.guide=true;assert.ok(shown());
  tick.rebind([{id:'line',shapes:()=>[]}]);assert.ok(!shown());
});

test('伸出的弩臂越过主角时，前面的弩仍看得清。转到背后挡人时淡出，转回来恢复',()=>{
  const scene=new T.Group(),feet=[0,0,0];
  const fort={id:'placed',type:'parts',at:[0,0,1.2],rank:0,
    parts:[{shape:'box',at:[0,1.3,0],size:[1,.8,3],color:'#405460',role:'aim'}]};
  const frame=addModMeshes(scene,[{id:'line',shapes:()=>[fort]}],null,{trails:true,styled:()=>false});
  const opacity=z=>{
    frame(feet,new T.Vector3(0,1.5,z));
    return scene.children.find(o=>o.userData.thing).userData.thing.mats[0].opacity;
  };
  assert.equal(opacity(-4),1);
  assert.ok(opacity(4)<.2);
  assert.equal(opacity(-4),1);
});

test('暂停往返的驿火保留火光，收起高处信标，白模和成品在恢复通行后都回到原尺寸',()=>{
  const scene=new T.Group(),lamp={id:'home',type:'beacon',at:[1,0,2],lit:true};
  let art=false;
  const frame=addModMeshes(scene,[{id:'things',shapes:()=>[lamp]}],null,
    {trails:{frontier:true},styled:()=>art});
  for(art of [false,true]){
    lamp.resting=true;frame([0,0,0]);
    const g=scene.children.find(x=>x.userData.spark),u=g.userData;
    assert.ok(g.scale.y<.4 && !u.spark.visible);
    assert.ok(art?u.wick.mesh.visible:u.fire.visible);
    lamp.resting=false;frame([0,0,0]);
    assert.equal(g.scale.y,1);
    assert.ok(u.spark.visible);
  }
});
