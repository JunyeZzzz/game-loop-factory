// Traverse the same road on two builds served from isolated local paths.
// The instruments only observe the game. There is no camera reset, teleport,
// clock override, inventory fixture or late-game save.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { walkTo } from './walk-to.mjs';
import { startTrace, endTrace } from './twilight-trace.mjs';
import { digest } from './review-receipt.mjs';

const [base,out,route='north']=process.argv.slice(2);
assert.ok(['north','mine','market'].includes(route));
const url=new URL(base);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && out);
url.searchParams.set('level','twilight');
const level=await (await fetch(new URL('levels/twilight.json',url))).json();
const result={route,level:digest(level),viewport:{width:920,height:560},stops:[],errors:[]};
await fs.mkdir(out,{recursive:true});
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await browser.newPage({viewport:result.viewport,deviceScaleFactor:.7});
p.setDefaultTimeout(60000);
p.on('console',message=>{if(message.text().startsWith('途中编译'))console.log(message.text());});
p.on('pageerror',e=>result.errors.push(e.message));
await p.addInitScript(()=>{
  window.routeFrames={slow:[],links:[]};
  let previous;
  const frame=()=>{
    const now=performance.now();
    if(previous && now-previous>150)window.routeFrames.slow.push([__act.steps,Math.round(now-previous)]);
    if(window.__act?.view.drawing.calls)previous=now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  const gl=WebGL2RenderingContext.prototype, actual=gl.linkProgram;
  const shaders=new WeakMap(),programs=new WeakMap(),source=gl.shaderSource,attach=gl.attachShader;
  gl.shaderSource=function(shader,code) {
    shaders.set(shader,code.split('\n').filter(l=>/^#define (SHADER_TYPE|USE_|HAS_NORMAL|FLIP_SIDED|DOUBLE_SIDED|OPAQUE)/.test(l)).map(l=>l.slice(8)));
    return source.call(this,shader,code);
  };
  gl.attachShader=function(program,shader) {
    programs.set(program,[...new Set([...(programs.get(program)||[]),...shaders.get(shader)])]);
    return attach.call(this,program,shader);
  };
  gl.linkProgram=function(...args) {
    if(window.__act?.view.drawing.calls) {
      window.routeFrames.links.push([__act.steps,programs.get(args[0])]);
      console.log('途中编译',__act.steps,programs.get(args[0]).join(' '));
    }
    return actual.apply(this,args);
  };
});
const steps=async count=>p.waitForFunction(n=>__act.steps>=n,await p.evaluate(n=>__act.steps+n,count));
const scatter=level.pieces.filter(d=>d.kind==='pickup' && d.item);
const driver=level.pieces.find(d=>d.ride), fare=driver.ride;
const stop=async (name,where,tickets=0)=>{
  await steps(10);
  const info=await p.evaluate(()=>{
    const {ch,world,cb,level,view,mods}=__act;
    let attached=0,instances=0;
    view.scene.traverse(m=>{if(m.isMesh)attached++;if(m.isInstancedMesh)instances++});
    return {trace:structuredClone(window.routeFrames),navigation:cb.nav.stats,pos:[...ch.feet],hp:cb.hero.hp,day:level.cycle,gold:world.state.wallet.gold,
      bag:world.state.bag,models:view.residency?.(),attached,instances,remaining:mods.find(m=>m.id==='things').readout().pickups};
  });
  // Passing any number of times must not gather a plant or mine a deposit.
  info.collected=scatter.filter(d=>!info.remaining.includes(d.id)).map(d=>d.id);
  delete info.remaining;
  const {rows,...stats}=await endTrace(p);
  if(rows[0]?.length>9) {
    info.minHealth=Math.min(...rows.map(row=>row[9]));
    info.longestStep=Math.max(...rows.slice(1).map((row,i)=>Math.hypot(row[10]-rows[i][10],row[12]-rows[i][12])));
  }
  await fs.writeFile(out+'/'+name+'.json',JSON.stringify(rows));
  assert.deepEqual(info.collected,[],'a road awarded unearned supplies');
  result.stops.push({name,...info,...stats});
  console.log(name,info.pos.map(v=>+v.toFixed(1)),stats.all.ms,stats.all.p95,stats.all.calls,info.attached,'hp',info.hp,'picked',info.collected.length);
  await p.screenshot({path:out+'/'+name+'.jpg',quality:88});
  const people=info.models?.people;
  if(people && /^(town|return)-/.test(name)) {
    const town=name.startsWith('town-');
    assert.equal(people.some(id=>id.endsWith(':'+driver.id)),!town);
    for(const shop of level.presentation.stalls)
      assert.equal(people.some(id=>id.endsWith(':'+shop.person)),town,shop.person);
  }
  for(const item of new Set(scatter.map(p=>p.item))) {
    const count=bag=>bag.filter(d=>d.item===item).reduce((n,d)=>n+(d.n||1),0);
    assert.equal(count(info.bag),count(level.start.bag),item);
  }
  assert.equal(info.gold,level.start.gold-fare.cost*tickets);
  assert.equal(info.day,0);
  assert.ok(Math.hypot(info.pos[0]-where[0],info.pos[2]-where[1])<2.2);
  assert.ok(info.hp>0);
  if(info.minHealth!=null) {
    assert.ok(info.minHealth>0,'fell in transit');
    assert.ok(info.longestStep<4,'respawn or travel on foot');
  }
};
const road=async (tag,points)=>{
  await startTrace(p,{movement:true});
  await p.keyboard.down('Shift');
  try {
    for(const [x,z] of points) await walkTo(p,false,x,z);
  } finally {await p.keyboard.up('Shift');}
  await stop(tag,points.at(-1));
};
try {
  await p.goto(url.href);
  await p.waitForFunction(()=>window.__act?.steps>30 && !document.querySelector('#curtain.on'));
  // The mine passes a hostile fighter. Keep that journey separate from
  // the repeatable, non-combat climb through the northern outpost.
  const {lane,exit,outpost,split}=level.waves.watch.trails.nodes;
  const path=route==='mine'?[[4,-3],[0,-8],[0,-15],[0,-25],[0,-32],[0,-45],[0,-53]]
    : [[6,8],lane,exit,outpost,split];
  for(let i=1;route!=='market' && i<=3;i++) {
    await road((route==='mine'?'bridge-':'pass-')+i,path);
    await road('camp-'+i,[...path.slice(0,-1).reverse(),[7.55,3.5]]);
  }
  const origin=await p.evaluate(()=>__act.view.residency?.());
  // The same player buys a return ticket and comes back to the camp
  // three times. Retained local resources should settle after warm-up.
  for(let i=1;i<=3;i++){
    const [x,,z]=driver.at;
    if(await p.evaluate(([x,z])=>Math.hypot(__act.ch.feet[0]-x,__act.ch.feet[2]-z)>2.1,[x,z])) {
      await walkTo(p,false,x+1.1,z);await steps(8);
    }
    await p.keyboard.press('f',{delay:155});
    const ticket=p.locator('.choice button').filter({hasText:'往返'}).first();
    await ticket.waitFor({state:'visible'});
    await startTrace(p);
    await ticket.click();await steps(60);
    await stop('town-'+i,[fare.to[0],fare.to[2]],i);
    await startTrace(p);
    await p.locator('.modebar button').filter({hasText:'回营'}).first().click();
    await steps(60);
    await stop('return-'+i,[7.55,3.5],i);
    if(route==='market' && origin) {
      const {models}=result.stops.at(-1);
      assert.equal(models.roofs,origin.roofs);
      assert.deepEqual(models.zones,origin.zones);
    }
  }
  if(route==='market' && await p.evaluate(()=>!!__act.build?.routes?.twilight && __act.view.drawing.active==='cel')) {
    assert.deepEqual(result.stops.at(-1).trace.links,[],'小镇往返不应重建着色程序');
  }
  assert.deepEqual(result.errors,[]);
  result.passed=true;
} catch(e) {
  await p.screenshot({path:out+'/stopped.jpg'}).catch(()=>{});
  const last=await p.evaluate(()=>({feet:window.__act?.ch.feet,hp:window.__act?.cb.hero.hp,mode:window.__act?.ch.mode})).catch(()=>null);
  console.log(last);
  result.interrupted={last,why:e.message};
  throw e;
} finally {
  await fs.writeFile(out+'/roads.json',JSON.stringify(result,null,2));
  await browser.close();
}
