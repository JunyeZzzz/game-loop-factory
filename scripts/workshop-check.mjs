// SU.60. Local browser walk through a particular authored reference. The
// recorder only reads the runtime. The screenshots still need visual review.
// CHROMIUM_PATH=/usr/bin/chromium node scripts/workshop-check.mjs http://127.0.0.1:4600/act/ /tmp/visit touch
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { walkTo } from './walk-to.mjs';
import { workshop } from './daybreak.mjs';
import { digest } from './review-receipt.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const [, , base, out, device='desktop'] = process.argv;
const url = new URL(base);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && out && ['touch','desktop'].includes(device));
url.searchParams.set('level','workshop');
const spec = workshop(), touch = device === 'touch';
const served = await (await fetch(new URL('levels/workshop.json',url))).json();
assert.equal(digest(served),digest(spec),'页面和样作不是同一版');
const smith = spec.pieces.find(p => p.fitting);
const door = spec.pieces.find(p => p.id === smith.counterRoom);
const [x,,z] = door.at;
const viewport = touch ? {width:390,height:844} : {width:1040,height:664};
const trace = { device, viewport, work:digest(served), build:await (await fetch(new URL('build.json',url))).json(), shots:[], errors:[] };
await fs.mkdir(out, {recursive:true});
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const p = await browser.newPage({viewport, isMobile:touch, hasTouch:touch});
  p.setDefaultTimeout(45000);
  p.on('pageerror',e=>trace.errors.push(e.message));
  const see = () => p.evaluate(() => {
    const {world,ch} = window.__act;
    const {equip,bag,wallet} = world.state;
    return {at:ch.feet, equip, bag, gold:wallet.gold};
  });
  const steps = async n=>p.waitForFunction(t=>window.__act.steps>=t,await p.evaluate(()=>window.__act.steps)+n);
  const shot = async name => {
    const file=device+'-'+name+'.jpg';
    await p.screenshot({path:path.join(out,file),quality:91});
    trace.shots.push({file,...await see()});
    console.log(file);
  };
  const press = loc=>touch ? loc.tap() : loc.click();
  const talk = ()=>touch ? press(p.locator('.touch-btn.talk')) : p.keyboard.press('f',{delay:180});
  const panel = p.locator('.panel.fitting');
  const stock = name=>panel.locator('.cells .cell').filter({hasText:name}).first();
  const action = name=>press(panel.locator('.acts button').filter({hasText:name}));
  const figure = () => panel.locator('.pack-portrait').evaluate(c=> {
    const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    if(!data.some((n,i)=>i%4===3 && n)) throw new Error('试穿区域空白');
    return c.toDataURL();
  });
  await p.goto(url.href);
  await p.waitForFunction(()=>window.__act?.steps>6&&!document.querySelector('#curtain.on'));
  await shot('camp');
  await talk();
  await press(p.locator('.choice button').filter({hasText:'往返'}));
  await steps(16);
  await shot('arrival');
  await walkTo(p,touch,x,-6.9);
  await steps(7);
  await shot('street');
  await walkTo(p,touch,x,z-1.5);
  await steps(12);
  await shot('counter');
  await talk();
  await panel.waitFor({state:'visible'});
  const before=await see();
  await press(stock('赤铜弯刀'));
  await shot('fitting');
  const front=await figure();
  await press(panel.locator('[data-turn]'));
  assert.notEqual(await figure(),front);
  await shot('back');
  await press(panel.locator('[data-turn]'));
  await press(stock('猎手软甲'));
  assert.notEqual(await figure(),front);
  await press(stock('赤铜弯刀'));
  assert.deepEqual(await see(),before,'试穿改变了玩家状态');
  for (const [label,slot] of [['赤铜弯刀','weapon'],['猎手软甲','body']]) {
    await press(stock(label));
    const id=spec.items.find(i=>i.name===label).id;
    await action('购买');
    const bought=await see();
    assert.ok(bought.bag.some(s=>s.item===id) && bought.equip[slot]!==id);
    await action('换上');
    assert.equal((await see()).equip[slot],id);
  }
  await shot('equipped');
  await press(panel.locator('[data-x]'));
  await steps(8);
  await shot('worn');
  const worn=await see();
  await press(p.locator('.modebar button').filter({hasText:'回营'}));
  await steps(14);
  await shot('return');
  const home=await see();
  assert.ok(Math.hypot(home.at[0]-spec.spawn[0],home.at[2]-spec.spawn[2])<6);
  assert.deepEqual(home.equip,worn.equip);
  assert.deepEqual(trace.errors,[]);
  trace.controlsPassed=true;
} finally {
  await fs.writeFile(path.join(out,device+'.json'),JSON.stringify(trace,null,2));
  await browser.close();
}
