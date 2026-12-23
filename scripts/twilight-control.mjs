// Local browser acceptance for inventory and detached controls. All changes
// go through visible buttons or user input. Only read the running scene.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright');
const [base,out,mode='desk']=process.argv.slice(2);
const url=new URL(base),touch=mode==='phone';
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && out);
url.searchParams.set('level','twilight');
url.searchParams.set('trace','cues');
await fs.mkdir(out,{recursive:true});
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:touch?{width:390,height:844}:{width:1080,height:660},
  isMobile:touch,hasTouch:touch,deviceScaleFactor:touch?1:.8});
p.setDefaultTimeout(95000);
const errors=[],shots=[];
p.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,200));});
const tap=o=>touch?o.tap():o.click();
const bar=key=>tap(p.locator('.modebar button:visible').filter({hasText:key}).first());
const steps=async(n=6)=>p.waitForFunction(k=>__act.steps>=k,await p.evaluate(()=>__act.steps)+n);
const sample=()=>p.evaluate(()=>{
  const a=__act,f=a.mods.find(m=>m.id==='field'),t=a.topView;
  return {mode:a.modes.now.id,active:a.modes.assist,feet:a.ch.feet,steps:a.steps,
    yaw:t.yaw,pitch:t.pitch,zoom:t.height,focus:t.focus,gold:a.world.state.wallet.gold,
    water:a.world.bag.count('water-scroll'),fire:a.world.bag.count('fire-scroll'),
    armed:f.armed,pools:f.readout().pools.map(x=>x.at),hits:a.cues.events.filter(q=>q.key==='impact' && q.subject==='hero').length};
});
async function shot(name){
  const s=await sample();
  console.log(name,s.mode,s.active,s.water,s.gold,s.hits,s.yaw,s.pitch);
  shots.push({name,...s});
  await p.screenshot({path:path.join(out,name+'.jpg'),quality:92});
  return s;
}
try{
  await p.goto(url.href);
  await p.waitForFunction(()=>window.__act?.steps>16 && !document.querySelector('#curtain.on'));
  await bar('俯视');await steps();
  const init=await sample();
  assert.ok(!init.active && !init.water && !init.fire);
  await bar('元素');
  const water=p.locator('.elements .scroll-card [data-i][data-mark=water]');
  assert.ok(await water.isDisabled());
  if(!touch){
    await p.keyboard.press('1',{delay:85});
    await p.locator('.elements .about').filter({hasText:'请先购买'}).waitFor();
  }
  await tap(p.locator('.elements [data-bulk="water"]'));
  await tap(p.locator('.elements [data-buy="fire"]'));
  await p.waitForFunction(()=>__act.world.bag.count('fire-scroll')===1);
  const bought=await shot('scrolls');
  assert.equal(bought.gold,init.gold-14);assert.equal(bought.water,5);
  await tap(water);await steps();
  assert.equal((await sample()).armed,'water');
  if(touch){
    const dev=await p.context().newCDPSession(p);
    const pair=(type,dx,dy,gap)=>dev.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:
      [{id:1,x:100+dx-gap,y:425+dy},{id:2,x:225+dx+gap,y:425+dy}]});
    await pair('touchStart',0,0,0);
    for(let i=1;i<=6;i++)await pair('touchMove',i*11,-i*8,i*4);
    await pair('touchEnd');
  }else{
    await p.mouse.move(490,310);await p.mouse.down({button:'right'});
    await p.mouse.move(626,246,{steps:5});await p.mouse.up({button:'right'});
  }
  await steps();
  const turned=await shot('orbit');
  assert.ok(Math.abs(turned.yaw-init.yaw)>.3 && Math.abs(turned.yaw-init.yaw)<1.3 && turned.pitch<init.pitch-10);
  if(touch)assert.ok(turned.zoom<init.zoom);
  assert.deepEqual(turned.focus,init.focus);
  assert.equal(turned.armed,'water');assert.equal(turned.water,5);
  await bar('取消施放');await steps();
  assert.equal((await sample()).armed,null);
  await bar('元素');await tap(water);await steps();
  const xy=await p.evaluate(()=>__act.view.project([1,__act.level.groundAt(1,5),5]));
  if(touch)await p.touchscreen.tap(...xy);else await p.mouse.click(...xy);
  await steps();
  const cast=await shot('cast');
  assert.equal(cast.water,4);assert.equal(cast.gold,bought.gold);
  assert.ok(cast.pools.some(([x,,z])=>Math.hypot(x-1,z-5)<.32));
  await bar('AI 守卫');await steps();
  await bar('开战');
  await p.waitForFunction(()=>__act.cues.events.some(q=>q.key==='impact' && q.subject==='hero'));
  const auto=await shot('guard');
  assert.ok(auto.active && auto.hits>0 && auto.fire===1 && auto.gold>=cast.gold);
  assert.ok(Math.hypot(auto.feet[0]-init.feet[0],auto.feet[2]-init.feet[2])>1);
  assert.deepEqual(auto.focus,turned.focus);
  await bar('停止托管');await steps();assert.ok(!(await sample()).active);
  await bar('AI 守卫');await steps();assert.ok((await sample()).active);
  await bar('回到主角');await steps();
  const body=await shot('body');
  assert.ok(!body.active && body.mode==='body' && body.fire===1);
  await bar('俯视');await steps();
  const reset=await sample();
  assert.ok(!reset.active);
  const handle=await p.locator('.modebar [data-icon=orbit]').boundingBox();
  const x=Math.round(handle.x+handle.width/2),y=Math.round(handle.y+handle.height/2);
  if(touch) {
    const dev=await p.context().newCDPSession(p);
    const drag=(type,i)=>dev.send('Input.dispatchTouchEvent',{type,touchPoints:
      type==='touchEnd'?[]:[{id:1,x:x-10*i,y:y-5*i}]});
    await drag('touchStart',0);
    for(let i=1;i<=7;i++)await drag('touchMove',i);
    await drag('touchEnd',7);
  }else{
    await p.mouse.move(x,y);await p.mouse.down();
    await p.mouse.move(x-70,y-35,{steps:5});await p.mouse.up();
  }
  await steps();
  const rotated=await shot('handle');
  assert.ok(Math.abs(rotated.yaw-reset.yaw-.56)<.02 && rotated.pitch<reset.pitch-9);
  await bar('转视角');await steps();
  assert.ok(Math.abs((await sample()).yaw-rotated.yaw-Math.PI/2)<.001);
  assert.deepEqual(errors,[]);
} catch(e) {
  await p.screenshot({path:path.join(out,'error.jpg')}).catch(()=>{});
  throw e;
} finally {
  await fs.writeFile(path.join(out,'result.json'),JSON.stringify({errors,shots},null,2)+'\n');
  await b.close();
}
