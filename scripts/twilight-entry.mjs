// Fresh browser, normal inputs and read-only observation. Run against a served act/ directory.
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { walkTo } from './walk-to.mjs';
const { chromium }=createRequire(import.meta.url)('playwright');
const [base,out,route='mine']=process.argv.slice(2);
const url=new URL(base);
assert.ok(['127.0.0.1','localhost'].includes(url.hostname) && out);
url.searchParams.set('level','twilight');
const spec=await (await fetch(new URL('levels/twilight.json',url))).json();
const paths={
  mine:['seam-0',[4,-3],[0,-8],[0,-15],[0,-20],[0,-25],[0,-32]],
  grove:['copse-0',[-4,-4],[-9,-10],[-14,-14],[-18,-18],[-19,-24]],
};
const [id,...waypoints]=paths[route];
const node=spec.pieces.find(p=>p.id===id);
const result={route,id,steps:[],errors:[]};
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await browser.newPage({viewport:{width:920,height:560},deviceScaleFactor:.7});
p.setDefaultTimeout(60000);
p.on('pageerror',e=>result.errors.push(e.message));
const stop=async name=>{
  await p.waitForFunction(n=>__act.steps>=n,await p.evaluate(()=>__act.steps+10));
  const info=await p.evaluate(()=>{
    const {ch,world,view,mods,cb}=__act;
    const things=mods.find(m=>m.id==='things');
    const {near,pickups}=things.readout();
    return {pos:[...ch.feet],hp:cb.hero.hp,bag:world.state.bag,near,pickups,verb:things.act(),models:view.residency()};
  });
  result.steps.push({name,...info});
  console.log(name,info.pos.map(v=>+v.toFixed(2)),info.hp,info.verb,info.models.active,info.models.roofs);
  await p.screenshot({path:out+'/'+name+'.jpg',quality:91});
  assert.ok(info.hp>0);
  return info;
};
const road=async points=>{
  await p.keyboard.down('Shift');
  try { for (const [x,z] of points)await walkTo(p,false,x,z); }
  finally {await p.keyboard.up('Shift');}
};
try {
  await p.goto(url.href);
  await p.waitForFunction(()=>window.__act?.steps>30 && !document.querySelector('#curtain.on'));
  const start=await stop('camp');
  await road(waypoints);
  const pass=await stop('road');
  assert.deepEqual(pass.bag,start.bag);
  const [x,,z]=node.at;
  await walkTo(p,false,x+1.16,z);
  const ready=await stop('ready');
  assert.deepEqual(ready.bag,start.bag);
  assert.equal(ready.near?.id,id);
  assert.ok(ready.verb.includes(node.gather));
  await p.keyboard.press('f',{delay:180});
  const taken=await stop('taken');
  const count=bag=>bag.filter(d=>d.item===node.item).reduce((n,d)=>n+(d.n||1),0);
  assert.equal(count(taken.bag),count(start.bag)+node.n);
  assert.ok(!taken.pickups.includes(id));
  await road([...waypoints].reverse().concat([[8.31,3.44]]));
  const end=await stop('return');
  assert.deepEqual(end.bag,taken.bag);
  assert.ok(!end.pickups.includes(id));
  assert.deepEqual(result.errors,[]);
  result.passed=true;
} catch(e) {
  await stop('stopped').catch(()=>{});
  result.failure=e.message;
  throw e;
} finally {
  await fs.writeFile(out+'/entry.json',JSON.stringify(result,null,2));
  await browser.close();
}
