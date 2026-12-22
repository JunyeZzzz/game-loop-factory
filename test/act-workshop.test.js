import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import { daybreak, workshop } from '../scripts/daybreak.mjs';
import { makeScene, run } from '../src/act/sim.js';
import { buildLevel } from '../src/act/level.js';
import { marketArt } from '../src/act/market-art.js';
import { createFollowCamera } from '../src/act/camera.js';
import { shopPanel } from '../src/act/panel.js';
import { dressPart } from '../src/act/finery.js';
import { lookOf, looksOf } from '../src/act/looks.js';

await R.init();
const camp = {x:8,z:4}, counter = {x:117,z:1.5};
function mount(spec, people) {
  const entry = {root:new T.Group(), replacements:new Set()};
  const frame = marketArt(entry,buildLevel(spec),{drawing:'cel'},spec.presentation,people);
  const items = () => entry.root.children.filter(m=>m.visible).flatMap(m=>m.children.filter(c=>c.visible));
  return {entry,frame,items};
}
const names = objects=>objects.map(o=>o.userData.item).sort();
const expected = ['axe','seal','vest'];
test('工坊另存，白模不改门、路、商店进货或战斗。营地远看不造店内模型，回来重用', () => {
  const old = daybreak(), spec = workshop();
  assert.notEqual(spec.name,old.name);
  assert.equal(old.presentation.stalls,undefined);
  const a=buildLevel(old), b=buildLevel(spec);
  // Each terrain instance creates its own sampling closures. Compare the
  // retained heights, vertices, indices and all other physical data instead.
  const physical = ({ terrain, ...solid }) => {
    if (!terrain) return solid;
    const {heightAt,paintAt,...surface}=terrain;
    return {...solid,surface};
  };
  assert.deepEqual(b.solids.map(physical),a.solids.map(physical));
  assert.deepEqual(b.rooms,a.rooms);
  assert.deepEqual(b.items,a.items);
  assert.deepEqual(b.spots.map(s=>s.shop),a.spots.map(s=>s.shop));
  const {frame,items,entry}=mount(spec);
  frame(camp);
  assert.equal(entry.root.children.length,0);
  frame(counter);
  assert.equal(entry.replacements.size,30);
  const seen=items();
  assert.deepEqual(names(seen),expected);
  const looks=looksOf(spec.looks);
  for(const o of seen) {
    const item=spec.items.find(d=>d.id===o.userData.item);
    const g=dressPart('cel',lookOf(item,looks));
    assert.deepEqual(g.attributes.color.array,o.geometry.attributes.color.array);
    assert.ok(o.geometry.attributes.position.array.every(Number.isFinite));
  }
  const count=entry.root.children.length;
  frame(camp);
  assert.ok(entry.root.children.every(m=>!m.visible));
  frame(counter);
  assert.equal(entry.root.children.length,count);
  assert.ok(items().every((o,i)=>o===seen[i]));
});

test('只保留交易、漏装陈列时，玩家应看见的实物检查失败。允许作者主动省略', () => {
  // The requested list lives outside the candidate. Never infer it from a damaged shop.
  const check=(spec,wanted)=>{
    const {frame,items}=mount(spec);
    frame(counter);
    const shown=names(items());
    return wanted.filter(id=>!shown.includes(id));
  };
  const broken=workshop();
  broken.presentation.stalls=broken.presentation.stalls.slice(0,2);
  assert.ok(broken.pieces.find(p=>p.fitting).shop.stock.length);
  assert.deepEqual(check(broken,expected),expected);
  assert.deepEqual(check(broken,[]),[]);
  const moved=workshop();
  moved.pieces.find(p=>p.fitting).shop.stock.pop();
  assert.deepEqual(check(moved,expected),['seal']);
  assert.deepEqual(check(moved,['axe','vest']),[]);
});

test('试穿、背面、钱不够、买下、换上、补货。柜台随真实库存，预览不改存档',t=>{
  const spec=workshop(), sc=makeScene(R,spec,{combat:true});
  t.after(()=>{sc.cb.nav.dispose();sc.phys.world.free();});
  run(sc,.12);
  const people=sc.mods.find(m=>m.id==='people'), w=sc.world;
  const shop=people.shop(spec.pieces.find(p=>p.fitting).id);
  const {frame,items}=mount(spec,people);
  frame(counter);
  assert.deepEqual(names(items()),expected);
  const shots=[];
  const p=shopPanel(w,shop,null,{preview:(_,item,back)=>shots.push([item.id,back])});
  const cell=p.sections()[0].cells[0], previous=w.state.equip.weapon;
  const before=JSON.stringify(w.state);
  p.portrait({},cell);p.turn();p.portrait({},cell);
  assert.deepEqual(shots,[['axe',false],['axe',true]]);
  assert.equal(JSON.stringify(w.state),before);
  const gold=w.state.wallet.gold;
  w.state.wallet.gold=0;
  assert.match(p.act(cell,'buy'),/钱不够/);
  frame(counter);
  assert.deepEqual(names(items()),expected);
  w.state.wallet.gold=gold;
  assert.match(p.act(cell,'buy'),/已买下/);
  frame(counter);
  assert.deepEqual(names(items()),['seal','vest']);
  assert.equal(w.state.equip.weapon,previous);
  assert.equal(p.detail(cell).actions[0].id,'wear');
  p.act(cell,'wear');
  assert.equal(w.state.equip.weapon,cell.item);
  assert.ok(w.bag.count(previous));
  assert.deepEqual(p.detail(cell).actions,[]);
  shop.reset();
  frame(counter);
  assert.deepEqual(names(items()),expected);
});

test('柜台侧移仅在选定房间，避墙、瞄准和回营继续使用底座镜头',()=>{
  const target=[0,0,0], update={target,indoors:true,counter:true};
  const cam=createFollowCamera({sweepBall:(_p,_dir,d)=>d});
  cam.reset({target});
  assert.equal(cam.update(.1,{target,indoors:true}).pos[0],0);
  assert.ok(cam.update(.2,update).pos[0]>.35);
  assert.ok(cam.update(.4,{...update,aim:true}).pos[0]<0);
  cam.update(.4,update);
  cam.reset({target});
  assert.equal(cam.counterK,0);
  const close=createFollowCamera({sweepBall:(_p,dir,d)=>dir[0]===1?0:d});
  close.reset({target});
  assert.equal(close.update(.2,update).pos[0],0);
});
