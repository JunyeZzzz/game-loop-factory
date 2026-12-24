import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { Group, Vector3 } from 'three';
import { campArt } from '../src/act/camp-art.js';
import { buildLevel } from '../src/act/level.js';
import { makeScene, run } from '../src/act/sim.js';
import { fAction, fTarget } from '../src/act/mods/index.js';
import { createSurfaces } from '../src/act/surfaces.js';
import { actionFor } from '../src/act/actions.js';
import { checkField } from '../src/act/field.js';
import { checkPlaceable } from '../src/act/place.js';
import { workshop } from '../scripts/daybreak.mjs';
import { watchWithTown } from '../scripts/twilight.mjs';

await R.init();
const spec=watchWithTown(workshop());
function play(fn,s=spec){
  const sc=makeScene(R,s,{combat:true});
  const mod=id=>sc.mods.find(m=>m.id===id);
  try{
    run(sc,.18);
    const at=(x,z)=>[x,sc.level.groundAt(x,z),z];
    const use=()=>run(sc,.1,t=>({talk:t<.025}));
    fn(sc,mod('field'),mod('line'),at,use);
  }finally{sc.cb.nav.dispose();sc.phys.world.free();}
}
const height=(sc,[x,y,z])=>sc.phys.ray([x,y+3,z],[0,-1,0],6);

test('搬石过门时旗绳不遮挡角色，转身远离后和俯视时仍能看见旗子',()=>{
  const level=buildLevel(spec),trails=spec.presentation.trails,root=new Group();
  const frame=campArt({root,replacements:new Set()},level,trails);
  const [x,z]=trails.signals[0], y=level.groundAt(x,z);
  const feet=[1.6,y,z-2], eye=new Vector3(1.6,y+3.2,z+1.1);
  frame(eye,.05,feet,true);
  const cord=root.children.find(o=>o.position.x===0 && o.position.z===z);
  assert.ok(cord?.visible);
  frame(eye,.05,feet,false);
  assert.ok(!cord.visible);
  frame(eye,.05,[1.6,y,z+4],false);
  assert.ok(cord.visible);
  frame(eye,.05,feet,false);
  assert.ok(!cord.visible);
  frame(eye,.05,feet,true);
  assert.ok(cord.visible);
});

test('塔座和营火有实体，弩口畅通，不能把塔建在人身上。撤走后旧地可通行，地阵仍可走过',()=>{
  play((sc,m,l,at)=>{
    const post=sc.level.spots.find(p=>p.id==='post1').at;
    const [x,y,z]=post;
    assert.equal(height(sc,at(0,0)).tag,'fort');
    sc.ch.teleport(post);
    run(sc,.15);
    assert.equal(l.build('post1','turret'),false);
    sc.ch.teleport(at(x,z-2.4),0);run(sc,.15);
    assert.equal(l.build('post1','turret'),true);
    run(sc,.1);
    const tower=l.placements()[0], low=[x,y+.82,z-1.4], high=[x,y+1.58,z-1.4];
    assert.equal(sc.phys.ray(low,[0,0,1],3)?.id,tower.id);
    assert.equal(sc.phys.ray(high,[0,0,1],3),null);
    run(sc,.92,()=>({move:[0,1]}));
    assert.ok(sc.ch.feet[2]<z-.65,'真走过去会被挡住');
    sc.ch.teleport(at(x,z-2.4),0);run(sc,.1);
    assert.ok(l.remove(tower.id));
    run(sc,.1);
    assert.equal(height(sc,post).tag,'ground');
    assert.ok(l.build('post1','tar'));
    run(sc,.85,()=>({move:[0,1]}));
    assert.ok(sc.ch.feet[2]>z+.4);
  });
});

test('堵路的箱子能推、搬、放。只在推离和停下时更新道路，拿着经过车夫也仍然可以放下',()=>{
  play((sc,m,l,at,use)=>{
    const pos=()=>m.readout().cargo.find(c=>c.id==='well')?.at;
    assert.equal(fAction(sc.mods),'驿站服务');
    const a=pos(),version=sc.cb.nav.version;
    assert.equal(height(sc,a).tag,'cargo');
    run(sc,1.45,()=>({move:[0,1]}));run(sc,.5);
    assert.ok(pos()[2]>a[2]+.55);
    assert.equal(sc.cb.nav.version,version+2);
    assert.equal(fAction(sc.mods),'搬水箱');
    use();
    assert.equal(m.held.id,'well');
    assert.ok(sc.ch.carrySpeed && sc.ch.anim.pose==='carry');
    assert.equal(height(sc,pos() || a).tag,'ground');
    sc.ch.teleport(at(8.31,3.44),-1.11);run(sc,.12);
    assert.equal(fTarget(sc.mods).id,'field');
    assert.equal(m.preview().ok,false);
    use();
    assert.ok(m.held,'不能隔人放下');
    sc.ch.teleport(at(8.31,3.44),0);run(sc,.1);use();
    assert.equal(m.held,null);assert.equal(sc.ch.carrySpeed,null);
    assert.equal(height(sc,pos()).tag,'cargo');
    assert.ok(!l.buildAt(pos(),'turret'));
    assert.ok(sc.cb.nav.for(sc.ch.T).path(at(8.31,3.44),at(8.31,7.8)).reached);
    assert.equal(fAction(sc.mods),'搬水箱');
    use();m.reset();run(sc,.1);
    assert.deepEqual(pos(),a);
    assert.equal(sc.ch.carrySpeed,null);
  });
});

test('搬一块路边的石头横在北路，直线变为绕行。搬走后沿原路可走',()=>{
  play((sc,m,l,at,use)=>{
    const map=sc.cb.nav.for(sc.ch.T),a=at(0,7),b=at(0,15);
    sc.ch.teleport(at(4.3,10.65),0);run(sc,.15);use();
    assert.equal(m.held.id,'cut');
    sc.ch.teleport(at(0,9.45),0);run(sc,.18);
    assert.equal(map.straight(a,b),true);
    use();
    assert.equal(height(sc,at(0,11)).tag,'cargo');
    assert.equal(map.straight(a,b),false);
    const detour=map.path(a,b);
    assert.ok(detour.reached && detour.points.some(p=>Math.abs(p[0])>.65));
    use();
    assert.equal(height(sc,at(0,11)).tag,'ground');
    assert.equal(map.straight(a,b),true);
  });
});

test('同一堵拒马的旋转、移位与拆除同步射线和实体。飞行单位真实抬升后越过低障碍',()=>{
  play((sc,m,l,at)=>{
    assert.ok(l.build('post5','barricade'));
    const t=l.placements()[0], [x,y,z]=t.at;
    const tip=[x+Math.cos(t.yaw)*.93,y,z-Math.sin(t.yaw)*.93];
    run(sc,.1);
    assert.equal(height(sc,tip).tag,'fort');
    l.point('post5');l.order('turn');l.order('turn');run(sc,.1);
    assert.equal(height(sc,tip).tag,'ground');
    l.order('move');
    assert.equal(l.order('land',l.ground(at(0,6))),undefined);
    run(sc,.1);
    assert.equal(height(sc,[x,y,z]).tag,'ground');
    assert.equal(height(sc,t.at).id,t.id);
    sc.ch.teleport(at(0,3.5),0);sc.ch.overBodies=true;
    let clearance=Infinity;
    run(sc,1.8,()=>{
      if(Math.abs(sc.ch.feet[2]-6)<.3)clearance=Math.min(clearance,sc.ch.feet[1]-t.at[1]);
      return {move:[0,1]};
    });
    assert.ok(Number.isFinite(clearance) && clearance>=t.def.solid);
    assert.ok(sc.ch.feet[2]>7.5);
    assert.ok(l.remove(t.id));run(sc,.1);
    assert.equal(height(sc,t.at).tag,'ground');
  });
});

test('复用大招按键，原有沙漏和雷击都保留优先权',()=>{
  const act=flags=>actionFor('power','tap',{hasField:true,...flags}).id;
  assert.equal(act({}),'element');
  assert.equal(act({hasThunder:true}),'thunder');
  assert.equal(act({hasSlow:true}),'slow');
});

test('修复前的素材场景可以关掉搬运，校验坏数据，不依赖画风、营地或敌人名称',()=>{
  assert.throws(()=>checkField({cargo:[spec.field.cargo[0],spec.field.cargo[0]]}),/唯一/);
  assert.throws(()=>checkField({cargo:[],range:0}),/范围|距离/);
  assert.ok(checkPlaceable({...spec.line.builds[0],solid:-.3}).length);
  const simple=structuredClone(spec);delete simple.field;
  play((sc,m,l,at)=>{
    assert.equal(m,undefined);
    assert.equal(height(sc,at(8.4,5.9)).tag,'ground');
  },simple);
});

function plain(){
  const fires=new Set(),hits=[],events=[];
  function unit(x,def={}){return {def,ch:{feet:[x,0,0]},hp:10,freeze:0,id:'id'+x};}
  const foes=[unit(4),unit(3.75,{flies:true}),unit(9),unit(4.1,{boss:true})];
  const react={source(s){fires.add(s.id);return {off:()=>fires.delete(s.id)};},has:(f,key)=>!!f.def[key]};
  const combat={foes,thunder(r,b,at,accept){return foes.filter(accept).map(f=>f.id);},
    strike(id,{dmg}){hits.push(id);foes.find(f=>f.id===id).hp-=dmg;}};
  const s=createSurfaces({react,combat,release(){},tell:(text,at,e)=>events.push(e)});
  const apply=(key,x)=>s.apply(key,[x,0,0],1.25);
  return {s,apply,fires,foes,events,hits,kinds:()=>s.pools.map(p=>p.kind)};
}

test('水洼传导只走连片，断开的水和飞行者不导电。冰面一次冻结，首领只减速，融化后可以再次导电',()=>{
  const {s,foes,apply,events,kinds}=plain();
  for(const x of [0,2,4,9])apply('water',x);
  apply('thunder',0);
  assert.deepEqual(events.at(-1).hits,['id4','id4.1']);
  apply('ice',0);s.step(.26,[]);
  assert.deepEqual(kinds(),['ice','ice','ice','water']);
  assert.equal(foes[0].freeze,.8);
  assert.equal(foes[1].slowT,undefined);
  assert.equal(foes[3].freeze,0);
  assert.ok(foes[3].slowBy<1);
  foes[0].freeze=0;s.step(.26,[]);
  assert.equal(foes[0].freeze,0,'留在原地不能永久定身');
  apply('fire',4);assert.deepEqual(kinds(),['water','water','water','water']);
  apply('fire',0);assert.equal(kinds()[0],'steam');
  s.step(5,[]);assert.equal(s.pools.length,3);
});

test('火阵点燃相连油迹，离开的火源及时移除。浇水灭火，同一敌人脚下重叠油火只受一次额外伤害',()=>{
  const {s,apply,fires,kinds,hits}=plain();
  for(const x of [0,2,4,5,9])apply('oil',x);
  s.step(.3,[{at:[0,0,0],def:{prime:'fire',fire:{r:.5}}}]);
  assert.deepEqual(kinds(),['blaze','blaze','blaze','blaze','oil']);
  assert.equal(fires.size,4);assert.equal(hits.filter(id=>id==='id4').length,1);
  apply('water',0);
  assert.equal(fires.size,3);assert.equal(kinds()[0],'steam');
  s.step(11,[]);assert.equal(fires.size,0);
  for(let x=0;x<50;x++)apply('fire',x*3);
  assert.equal(fires.size,16);s.clear();assert.equal(fires.size,0);
});

test('阵法和伙伴的元素能接到已有地表。选中取消不施放，水箱只耗一次，冷却内不能连发',()=>{
  play((sc,m,l,at,use)=>{
    sc.ch.teleport(at(8.4,4.8),0);run(sc,.2);
    use();m.open();run(sc,.15);
    assert.equal(m.readout().pools.length,3);
    assert.equal(m.readout().cargo.length,5);
    assert.equal(m.cooldown,0);
    const p=m.readout().pools[0].at;
    m.open(true);assert.ok(m.buy('fire'));m.choose(2);m.cancel();m.pointAt(p);run(sc,.1);
    assert.equal(sc.world.bag.count('fire-scroll'),1);
    assert.equal(m.readout().pools[0].kind,'water');
    const skill=Object.values(spec.pets.kinds).find(k=>k.element==='冰').skills[0];
    sc.mods.find(o=>o.id==='pets').events.push({type:'skill',contact:skill.contact,at:p});
    m.step(.016,{});
    assert.ok(m.readout().pools.every(v=>v.kind==='ice'));
    m.open(true);m.choose(2);m.pointAt(p);run(sc,.1);
    assert.ok(m.readout().pools.every(v=>v.kind==='water'));
    assert.ok(m.cooldown>0);m.open(true);
    assert.ok(m.choice().options.slice(0,4).every(o=>o.disabled));
    m.choose(1);assert.equal(m.armed,null);m.cancel();
    assert.ok(l.build('post1','tar'));run(sc,.4);
    assert.ok(m.readout().pools.every(v=>v.kind==='ice'));
  });
});

test('北路来敌被冻住，融冰后能定点雷击活动目标，待命敌人不受伤',()=>{
  play((sc,m,l,at)=>{
    const waves=sc.mods.find(o=>o.id==='waves');
    const cast=(i,p)=>{
      m.open(true);assert.ok(m.buy(m.choice().options[i].spell));
      m.choose(i);m.pointAt(p);run(sc,.06);
      assert.equal(m.armed,null);
    };
    const p=at(0,11);
    cast(0,p);
    assert.ok(waves.call());
    run(sc,3.2);cast(1,p);
    let frozen;
    for(let i=0;i<120 && !frozen;i++){
      run(sc,.1);
      frozen=sc.cb.foes.find(f=>f.lane && !f.gone && f.freeze>.35 && f.hp>0);
    }
    assert.ok(frozen,'实际走进冰面的敌人被冻住');
    assert.equal(m.cooldown,0);
    cast(2,p);
    assert.equal(m.readout().pools[0].kind,'water');
    run(sc,3.1);
    const waiting=sc.cb.foes.find(f=>f.dormant), hp=waiting?.hp;
    // Use the moving victim's actual position, even if it has left the pool.
    const target=sc.cb.foes.find(f=>f.lane && !f.dormant && f.hp>0 && !f.gone &&
      Math.hypot(f.ch.feet[0]-sc.ch.feet[0],f.ch.feet[2]-sc.ch.feet[2])<15);
    assert.ok(target);
    const before=target.hp;
    cast(3,[...target.ch.feet]);
    assert.ok(target.hp<before);
    if(waiting?.dormant)assert.equal(waiting.hp,hp);
  });
});

test('地阵只激发同一批水一次，火融冰后能接雷，补水或移阵可重触发',()=>{
  const {s,apply,kinds}=plain();
  const frost={def:{prime:'ice',slows:{r:2}},at:[0,0,0]};
  apply('water',0);s.step(.26,[frost]);
  assert.deepEqual(kinds(),['ice']);
  apply('fire',0);s.step(.26,[frost]);
  assert.deepEqual(kinds(),['water']);
  apply('thunder',0);
  assert.ok(s.pools[0].charge>0);
  apply('water',0);s.step(.26,[frost]);
  assert.deepEqual(kinds(),['ice']);
  s.step(12.2,[frost]);
  assert.deepEqual(kinds(),['water']);
  frost.at=[1,0,0];s.step(.26,[frost]);
  assert.deepEqual(kinds(),['ice']);
});

test('火、霜两阵重叠，建造顺序不改变新泼的水变蒸汽后散去',()=>{
  const frost={def:{prime:'ice',slows:{r:2}},at:[-1,0,0]};
  const fire={def:{prime:'fire',fire:{r:2}},at:[1,0,0]};
  for(const pair of [[frost,fire],[fire,frost]]){
    const {s,apply,kinds}=plain();
    apply('water',0);s.step(.26,pair);
    assert.deepEqual(kinds(),['steam']);
    s.step(4.1,pair);assert.deepEqual(kinds(),[]);
  }
});

test('俯视施法穿过方石取地面，普通点选仍命中方石。瞄准霜冻阵外沿不会被拉进火油阵',()=>{
  const camp=structuredClone(spec);
  camp.field.cargo.find(m=>m.id==='cut').at=[.58,9.9];
  play((sc,field,line,at)=>{
    assert.ok(line.buildAt(at(0,7.5),'tar'));
    assert.ok(line.buildAt(at(0,4.1),'oil'));
    const target=at(0,10.8);
    const from=at(0,0);
    from[1]+=29;
    from[2]-=29/Math.tan(62*Math.PI/180);
    const delta=target.map((x,i)=>x-from[i]);
    const dir=delta.map(x=>x/Math.hypot(...delta));
    const solid=sc.phys.ray(from,dir,600);
    assert.equal(solid.tag,'cargo');
    assert.ok(solid.point[2]-4.1<4+2.3,'方石顶面在两阵重叠区');
    const ground=sc.phys.groundRay(from,dir,600);
    assert.ok(Math.abs(ground.point[2]-10.8)<.05);
    assert.ok(field.buy('water'));
    field.open(true);
    field.choose(field.choice().options.findIndex(o=>o.mark==='water'));
    field.pointAt(ground.point);
    run(sc,.55);
    assert.deepEqual(field.readout().pools.map(p=>p.kind),['ice']);
  },camp);
});
