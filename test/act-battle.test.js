import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {makeScene,run} from '../src/act/sim.js';
import {checkModes} from '../src/act/modes.js';
import {startMeta} from '../src/act/world.js';
import {deployment} from '../src/act/battle.js';
import {twilight} from '../scripts/twilight.mjs';
import {workshop} from '../scripts/daybreak.mjs';

await R.init();
const spec=twilight(workshop());
function create(t,copy,cycle=0){
  const meta=copy?.meta || startMeta(spec);
  if(!copy)meta.stats.cycle=cycle;
  const sc=makeScene(R,spec,{combat:true,meta});
  t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
  const mod=id=>sc.mods.find(m=>m.id===id),b=sc.modes.battle;
  if(copy)assert.ok(b.begin(copy));
  else run(sc,.2);
  return {sc,b,line:mod('line'),pets:mod('pets'),waves:mod('waves'),field:mod('field')};
}
const drills=(t,cycle=0)=>create(t,create(t,null,cycle).b.snapshot());
const role=(b,rank)=>b.plan.teams[0].soldiers.find(f=>f.squadRole===rank);
const go=(sc,secs,it)=>run(sc,secs,()=>it);
const up=f=>f.ch.feet[2];

test('开战前复制当天的塔、驻守、搬运物、地表与物资。演练战损不回写',t=>{
  const {sc,b,line,pets,field}=create(t);
  assert.equal(pets.adopt('sprig'),'');
  assert.ok(line.build('post1','turret'));
  assert.ok(line.station('sprig','post2'));
  field.open(true);assert.ok(field.buy('water'));
  field.choose(0);field.pointAt([1,0,6]);run(sc,.1);
  assert.ok(field.readout().pools.length);
  const before=structuredClone(sc.world.meta()),copy=b.snapshot();
  const other=create(t,copy);
  assert.deepEqual(other.line.fortRows(),line.fortRows());
  assert.deepEqual(other.line.garrison(),line.garrison());
  assert.deepEqual(other.field.readout(),field.readout());
  assert.equal(other.b.snapshot(),null);
  other.line.placements()[0].hp=1;
  other.sc.world.state.wallet.gold++;
  other.b.launch();run(other.sc,.2);
  assert.ok(line.placements()[0].hp>1);
  assert.deepEqual(sc.world.meta(),before);
  assert.equal(line.threats.length,0);
});

test('实阵换路、调头、换位只作用于待命士兵。每人只出场一次，切换无复活',t=>{
  const {sc,b,waves}=drills(t);
  const g=b.plan.teams[0];
  g.lane=b.lanes[1];g.heading=1;g.form('wedge');
  const selected=role(b,'rider');
  g.swap(g.slots.indexOf(selected),2);
  const rows=deployment(g,sc.level,sc.phys);
  assert.equal(rows[0].f,selected);
  b.plan.selected=selected;
  assert.ok(b.launch());assert.equal(b.launch(),false);
  assert.equal(b.controlled,selected);
  assert.equal(waves.readout().wave,1);
  for(const {f,at,yaw} of rows){
    assert.equal(f.lane,g.lane);
    assert.ok(Math.hypot(...f.ch.feet.map((x,i)=>x-at[i]))<.1);
    assert.ok(Math.cos(f.ch.yaw-yaw)>.999);
    assert.ok(!f.dormant && f.hp>0);
  }
  assert.equal(b.live().length,rows.length);
  assert.equal(b.choose(sc.cb.hero),false);
  assert.equal(b.choose(sc.cb.foes.find(f=>f.dormant)),false);
  assert.equal(b.choose({...selected}),false);
  const actor=b.live()[1];
  sc.cb.strike(selected.id,{dmg:400,poise:15},selected.ch.feet,'test');
  assert.equal(b.settle(),selected);
  assert.equal(b.controlled,null);
  assert.ok(!b.choose(selected) && b.choose(actor));
  assert.ok(b.choose(sc.cb.hero,false));
  assert.equal(b.focus,sc.cb.hero);
  assert.ok(!actor.pilot && !b.controlled);
});

test('操控骑兵时主角仍能自行战斗，交接不中断冲锋，不折回旧路点，不清冷却',t=>{
  const {sc,b}=drills(t);
  const rider=b.plan.selected=role(b,'rider'),captain=role(b,'captain');
  assert.ok(b.launch());
  const input={move:[0,-1],guard:true,camYaw:Math.PI};
  const trace=go(sc,.22,input);
  assert.ok(trace.flatMap(q=>q.mods).some(e=>e.type==='lower-lance' && e.by===rider.id));
  assert.ok(rider.charge);
  const action=rider.charge,cool=b.info.cool;
  assert.ok(b.choose(captain));assert.equal(rider.pilot,null);
  go(sc,.1,{guard:true});
  assert.equal(rider.charge,action);
  assert.ok(captain.callUntil>sc.cb.time);
  assert.ok(b.choose(rider));
  assert.ok(b.info.cool<cool && b.info.cool>0);
  const z=up(rider);
  const advance=go(sc,2.25,input);
  assert.ok(up(rider)<z-10);
  assert.ok(rider.li>=2);
  assert.ok(!advance.flatMap(q=>q.mods).some(e=>e.type==='lower-lance' && e.by===rider.id));
  const after=up(rider);
  assert.ok(b.choose(rider,false));run(sc,.45);
  assert.ok(up(rider)<=after+.25);
});

test('弩手用同一条抛物线、装填与伤害规则。接手不刷新射击，近战出手不转向',t=>{
  const {sc,b}=drills(t);
  const bow=b.plan.selected=role(b,'archer'),axe=role(b,'breach');
  b.launch();
  const input={attack:true,camYaw:Math.PI};
  go(sc,.2,input);
  const draw=bow.siegeDraw;
  assert.ok(draw>0 && draw<1);
  b.choose(bow,false);b.choose(bow);assert.equal(bow.siegeDraw,draw);
  const shots=go(sc,.6,input).flatMap(q=>q.mods).filter(e=>e.type==='salvo' && e.by===bow.id);
  assert.equal(shots.length,1);
  assert.ok(sc.cb.arrows.some(a=>a.id===shots[0].projectile && a.spec.grav>0));
  const hp=bow.hp,cd=b.info.cool;
  b.choose(axe);
  go(sc,Math.max(0,axe.cool)+.08,{camYaw:-1,attack:true});
  const swing=axe.act;
  assert.equal(swing.kind,'swing');
  b.choose(bow);assert.equal(bow.hp,hp);
  assert.ok(b.info.cool>0 && b.info.cool<cd);
  go(sc,.15,input);assert.equal(axe.act,swing);assert.equal(swing.yaw,-1);
});

test('旁观主角屏蔽背包、互动、点地与战斗输入，接手立即交还，保留波间整备',t=>{
  const {sc,b,line,waves,field}=create(t);
  assert.ok(checkModes({battle:'yes'}).length);
  assert.ok(b.watch());
  assert.equal(sc.modes.now.id,'body');
  const it={move:[1,0],attack:true,guard:true,power:true,talk:true,point:{mod:'line',id:'post1'}};
  go(sc,.22,it);assert.equal(sc.cb.hero.act,null);assert.ok(!line.choice() && !field.choice());
  b.resume();assert.equal(sc.modes.body(it),it);
  assert.ok(waves.call());assert.equal(b.snapshot(),null);assert.ok(b.watch());
  const trace=go(sc,7,it);
  assert.ok(trace.flatMap(q=>q.events).some(e=>e.by==='hero' && e.type==='shoot'));
  assert.ok(!line.choice() && !field.choice());
  b.resume();assert.equal(sc.modes.body(it),it);
});

test('最后一人倒下进入下一轮布阵。双路同发，胜负仅结算一次',t=>{
  const {sc,b,waves}=drills(t);
  for(let n=1;n<=3;n++){
    assert.equal(b.plan.wave,n);
    if(n===3)assert.equal(b.plan.teams.length,2);
    assert.ok(b.launch(false));
    const ids=b.live().map(f=>f.id);
    for(const f of b.live())sc.cb.strike(f.id,{dmg:500,poise:30},f.ch.feet,'test');
    run(sc,.15);
    assert.equal(waves.readout().wave,n);
    assert.ok(!b.live().some(f=>ids.includes(f.id)));
    assert.equal(b.controlled,null);
    if(n<3)assert.ok(waves.intermission && b.plan && !b.result);
  }
  assert.equal(b.result,'defence');assert.equal(b.focus,null);
  assert.equal(b.launch(),false);
});

test('攻方只能贴近并面朝守点持续破坏，转身、离开和硬直都不能隔空拆家',t=>{
  const {sc,b,line}=drills(t);
  const f=b.plan.selected=role(b,'breach');
  // Leave the hero idle here to distinguish reach from interruptions by their arrows.
  sc.modes.body=it=>b.input(it,{step:()=>({})});
  b.launch();
  const start=line.durability;
  // Isolate the reach and facing of a single fighter from its column.
  const p=[0,sc.level.groundAt(0,2),2];
  f.ch.teleport(p,0);
  go(sc,.25,{camYaw:0,attack:true});
  assert.ok(!f.gnawT);
  const hits=go(sc,2.15,{camYaw:Math.PI,attack:true});
  assert.ok(hits.flatMap(q=>q.mods).some(e=>e.type==='breach' && e.by===f.id && e.to==='guard'));
  const after=line.durability;assert.ok(after<start);
  f.freeze=1.3;
  go(sc,1.1,{camYaw:Math.PI,attack:true});
  assert.equal(line.durability,after);
  f.ch.teleport([0,sc.level.groundAt(0,12),12],Math.PI);
  go(sc,1.6,{camYaw:Math.PI,attack:true});
  assert.equal(line.durability,after);
});

test('同一愿望各夜各入口的三个阵形都有实地落脚点，失败时不唤醒半队',t=>{
  const {b,sc,waves}=drills(t,2);
  for(const g of b.plan.teams){
    const initial=g.lane;
    for(const lane of b.lanes)for(const kind of ['screen','wedge','column'])for(const heading of [-1,0,1]){
      g.lane=lane;g.form(kind);g.heading=heading;
      const rows=deployment(g,sc.level,sc.phys);
      assert.equal(rows?.length,g.soldiers.length,lane.id+' '+kind+' '+heading);
      for(const {f,at} of rows)assert.ok(rows.every(r=>f===r.f ||
        Math.hypot(r.at[0]-at[0],r.at[2]-at[2])>f.ch.T.radius+r.f.ch.T.radius));
    }
    g.lane=initial;
  }
  const check=sc.phys.bodyBlocked;
  sc.phys.bodyBlocked=()=>true;
  assert.equal(b.launch(),false);
  sc.phys.bodyBlocked=check;
  assert.equal(waves.readout().wave,0);
  assert.equal(b.live().length,0);
  assert.ok(b.launch());
});

test('弩车被贴身截停时，中断蓄力，只能近身反击，换成托管也不能发射',t=>{
  const {sc,b}=drills(t,1);
  const gun=b.plan.teams.flatMap(g=>g.soldiers).find(f=>f.squadRole==='battery');
  assert.ok(gun);
  b.plan.selected=gun;
  assert.ok(b.launch());
  const attack={camYaw:Math.PI,attack:true};
  go(sc,.25,attack);
  assert.ok(gun.siegeDraw>0 && b.info.gun);
  const [x,,z]=gun.ch.feet;
  sc.ch.teleport([x,sc.level.groundAt(x,z-2),z-2],0);
  const step=go(sc,.1,attack);
  assert.ok(b.info.pinned && !b.info.gun);
  assert.equal(gun.siegeDraw,0);
  assert.ok(!step.flatMap(f=>f.mods).some(e=>e.type==='salvo' && e.by===gun.id));
  assert.ok(b.choose(gun,false));
  run(sc,.2);
  assert.equal(gun.siegeDraw,0);
});
