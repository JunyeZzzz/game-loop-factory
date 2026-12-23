// Disposable local browser profile, production watch and visible controls.
// Read positions to steer and verify. No scene edits, preloaded save or skipped wave.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {walkTo} from './walk-to.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const [base,out]=process.argv.slice(2),url=new URL(base);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && out);
url.searchParams.set('level','twilight');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await browser.newPage({viewport:{width:968,height:610},deviceScaleFactor:.85});
p.setDefaultTimeout(90000);
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
const click=(where,name)=>p.locator(where+' button:visible').filter({hasText:name}).first().click();
const bar=name=>click('.modebar',name);
const open=()=>p.waitForFunction(()=>window.__act?.steps>16 && !document.querySelector('#curtain.on'));
const steps=async(n=6)=>p.waitForFunction(k=>__act.steps>=k,await p.evaluate(()=>__act.steps)+n);
const shot=async name=>{
  console.log(name,await p.evaluate(()=>{
    const a=__act,w=a.mods.find(m=>m.id==='waves');
    return [a.level.cycle,w.hour,w.readout().wave,a.modes.now.id,a.ch.feet.map(Math.round),
      a.world.state.wallet.gold,a.world.state.crew.roster.map(r=>r.id)];
  }));
  await p.screenshot({path:path.join(out,name+'.jpg'),quality:94});
};
const build=async(id,name)=>{
  const xy=await p.evaluate(id=>{
    const a=__act,t=a.mods.find(m=>m.id==='line').targets().find(o=>o.id===id);
    return a.view.project(t.at);
  },id);
  await p.mouse.click(...xy);
  await p.locator('.choice.deploy [data-i][aria-label^="'+name+' "]').first().click();
  await steps();
};
const rock=()=>p.evaluate(()=>{
  const a=__act,f=a.cb.foes.find(o=>o.id==='wild-kind3'),[x,,z]=f.ch.feet;
  const dx=x-a.ch.feet[0],dz=z-a.ch.feet[2],off=Math.atan2(dx,dz)-a.cam.yaw;
  return {d:Math.hypot(dx,dz),turn:Math.atan2(Math.sin(off),Math.cos(off)),lock:a.cb.lock?.id,
    hidden:f.obscured,hp:f.hp,stun:f.dazed>0,near:a.mods.find(o=>o.id==='catch').candidate()};
});
const checkTeam=()=>p.evaluate(()=>__act.mods.find(m=>m.id==='pets').readout().roster.map(r=>r.id));
try{
  await p.goto(url.href);await open();
  await bar('俯视');await steps(14);
  await build('post1','松木连弩');await build('post6','远射重弩');
  await bar('AI 守卫');await steps();await shot('built');
  for(let n=0;n<3;n++){
    if(n>0)await build(n===1?'post2':'post4','松木连弩');
    await bar(n===0?'开战':'下一波');
    await p.waitForFunction(n=>__act.mods.some(m=>m.id==='waves' && m.readout().wave===n),n+1);
    await p.waitForFunction(()=>{
      const mod=id=>__act.mods.find(m=>m.id===id),w=mod('waves');
      return w.intermission || w.held || mod('line').lost;
    },null,{timeout:360000});
    assert.ok(!await p.evaluate(()=>__act.mods.find(m=>m.id==='line').lost));
    await steps();await shot('wave'+(n+1));
  }
  assert.ok(await p.evaluate(()=>__act.modes.now.id==='body' && !__act.modes.assist));
  assert.ok((await rock()).hidden);
  if(await p.evaluate(()=>!!__act.cb.hero.wpn.aim)){
    await bar('武器');await click('.hud.wheel','近战');
    await p.locator('.hud.wheel .mid').filter({hasText:'装备'}).click();await steps();
  }
  await p.keyboard.down('Shift');
  try{
    for(const [x,z] of [[4,-2],[0,-6],[0,-9],[0,-20],[0,-31]])await walkTo(p,false,x,z);
  }finally{await p.keyboard.up('Shift');}
  await steps();
  for(let i=0;i<4;i++){
    const {turn}=await rock();
    if(Math.abs(turn)<.5)break;
    const dx=Math.sign(turn)*Math.min(560,Math.abs(turn/.0024));
    await p.mouse.move(445+dx/2,294);await p.mouse.down();
    await p.mouse.move(445-dx/2,294,{steps:3});await p.mouse.up();await steps();
  }
  await shot('approach');
  const initial=await rock();
  assert.ok(!initial.hidden && !initial.stun && initial.d<13);
  await p.keyboard.press('q',{delay:90});await steps();
  assert.equal((await rock()).lock,'wild-kind3');
  for(let i=0;i<26;i++){
    const s=await rock();
    if(s.stun && s.near)break;
    assert.ok(s.d<12);
    if(s.d>2.2 || s.stun){
      await p.keyboard.down('w');await steps(Math.min(Math.floor((s.d-1)*6),22));
      await p.keyboard.up('w');
    }
    if(!s.stun)await p.keyboard.press('j',{delay:90});
    await steps(12);
    if(i===2)await shot('duel');
  }
  const stunned=await rock();
  assert.ok(stunned.stun && stunned.hp<initial.hp && stunned.near==='wild-kind3');
  await shot('catch');
  await p.keyboard.press('f',{delay:90});
  await p.locator('.choice.arrival:visible').waitFor();
  await p.waitForFunction(()=>__act.mods.find(m=>m.id==='pets').arrival!=null);
  await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  await shot('caught');
  assert.deepEqual(await checkTeam(),['wild-kind3']);
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('glf-save:twilight')).meta.crew.roster.map(r=>r.id)),['wild-kind3']);
  await click('.choice.arrival','留在原地');
  await p.waitForFunction(()=>__act.mods.find(m=>m.id==='pets').readout().roster[0].waiting);
  await steps();await shot('stay');
  await bar('伙伴');await p.locator('.collection:visible').waitFor();await shot('team');
  await click('.collection','召回跟随');
  await p.waitForFunction(()=>!__act.mods.find(m=>m.id==='pets').readout().roster[0].waiting);
  await steps(24);await shot('recall');
  await bar('战报');await click('.hud.panel','继续探索');await steps();
  assert.ok(await p.evaluate(()=>__act.level.cycle===0 && __act.mods.find(m=>m.id==='waves').held));
  await bar('战报');await p.locator('.hud.panel:visible').waitFor();await shot('report');
  await click('.hud.panel','回营整备');
  await p.waitForFunction(()=>__act.level.cycle===1);await steps(32);await shot('day2');
  assert.deepEqual(await checkTeam(),['wild-kind3']);
  await p.reload();await open();await steps(12);await shot('restore');
  assert.deepEqual(await checkTeam(),['wild-kind3']);
  assert.ok(await p.evaluate(()=>__act.level.cycle===1 && __act.mods.find(m=>m.id==='waves').waitingForCall()));
  assert.deepEqual(errors,[]);
}catch(e){
  console.error(errors);await shot('error').catch(()=>{});throw e;
}finally{await browser.close();}
