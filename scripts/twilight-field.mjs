// Local input replay. Observe live state, never change it or reuse a player's profile.
// CHROMIUM_PATH=/usr/bin/chromium node scripts/twilight-field.mjs http://127.0.0.1:3000/act/ /tmp/watch touch
import { createRequire } from 'node:module';
const { chromium }=createRequire(import.meta.url)('playwright');
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { walkTo } from './walk-to.mjs';

const [base,out,mode='desktop']=process.argv.slice(2);
const url=new URL(base);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && out && ['desktop','touch'].includes(mode));
url.searchParams.set('level','twilight');
await fs.mkdir(out,{recursive:true});
const touch=mode==='touch';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const results={mode,shots:[],errors:[]};
try{
  const p=await browser.newPage({viewport:touch?{width:390,height:844}:{width:970,height:606},
    deviceScaleFactor:touch?1:.8,hasTouch:touch,isMobile:touch});
  p.setDefaultTimeout(50000);
  p.on('pageerror',e=>results.errors.push(String(e)));
  const snap=async name=>{
    await p.waitForTimeout(name==='storm'?35:320);
    await p.screenshot({path:path.join(out,name+'.jpg'),quality:90});
    const current=await p.evaluate(()=>{
      const a=__act, f=a.mods.find(m=>m.id==='field'), q=f.readout();
      return {step:a.steps,mode:a.modes.now.id,held:q.held,armed:q.armed,
        pools:q.pools.map(v=>v.kind),charged:q.pools.filter(v=>v.charge>0).length};
    });
    results.shots.push({name,...current});
    console.log(name,current.step,current.held,current.pools,current.charged);
    return current;
  };
  const steps=async(n=6)=>p.waitForFunction(k=>__act.steps>=k,await p.evaluate(()=>__act.steps)+n);
  const tap=loc=>touch?loc.tap():loc.click();
  const pick=(s,name)=>tap(p.locator(s+' button:visible').filter({hasText:name}).first());
  const bar=name=>pick('.modebar',name);
  const palette=label=>touch ? bar(label) : p.keyboard.press('u',{delay:85});
  const use=()=>touch?tap(p.locator('.touch-btn.talk')):p.keyboard.press('f',{delay:95});
  const click=async(x,y)=>touch?p.touchscreen.tap(x,y):p.mouse.click(x,y);
  const field=()=>p.evaluate(()=>__act.mods.find(m=>m.id==='field').readout());
  await p.goto(url.href);
  await p.waitForFunction(()=>window.__act?.steps>18 && !document.querySelector('#curtain.on'),null,{timeout:90000});
  await p.waitForTimeout(520);
  await snap('camp');
  await palette('元素');
  await p.locator('.elements .find').waitFor();
  await snap('elements');
  for(const key of ['ice','fire','fire','thunder'])
    await tap(p.locator('.elements [data-buy="'+key+'"]'));
  await pick('.elements','水箱');
  await steps();
  assert.match(await p.locator('.goal').innerText(),/水箱/);
  if(!touch) {
    // Cancelling a prepared cast must leave the world and cooldown alone.
    await palette('元素');
    await pick('.elements','落雷');
    await steps(3);
    assert.equal((await field()).armed,'thunder');
    await p.keyboard.press('j',{delay:130});
    await steps(2);
    assert.ok(!await p.evaluate(()=>__act.cb.hero.act));
    await p.keyboard.press('Escape');
    await steps(3);
    const cancelled=await field();
    assert.equal(cancelled.armed,null);
    assert.equal(cancelled.cooldown,0);
    assert.equal(cancelled.pools.length,0);
  }
  await walkTo(p,touch,8.4,4.95);
  await steps();
  await use();
  await steps();
  assert.equal((await snap('carry')).held,'well');
  if(touch)assert.equal(await p.locator('.touch-btn.attack').isVisible(),false);
  await walkTo(p,touch,5.4,6.6);
  await steps();
  await palette('倒水');
  await steps();
  assert.ok((await snap('pour')).pools.length>=2);
  await bar('俯视');
  await steps();
  const [pool]=(await field()).pools;
  for(const [label,name,kind] of [['凝冰','ice','ice'],['引火','melt','water'],['落雷','storm','water']]){
    await p.waitForFunction(()=>__act.mods.find(m=>m.id==='field').cooldown===0);
    await palette('元素');
    await pick('.elements',label);
    await steps(3);
    const xy=await p.evaluate(at=>__act.view.project(at),pool.at);
    await click(...xy);
    await steps(2);
    const q=await field();
    assert.ok(q.pools.length>1 && q.pools.every(v=>v.kind===kind));
    if(name==='storm')assert.ok(q.pools.every(v=>v.charge>0));
    await snap(name);
  }
  await bar('回到主角');
  await steps();
  await tap(p.locator('.views .head'));
  await snap('options');
  await pick('.views','守夜手册');
  await snap('help');
  await pick('.help','关闭');
  await steps();
  if(touch)await tap(p.locator('.touch-btn.bag'));else await bar('背包');
  await p.locator('.panel.loadout:visible').waitFor();
  await snap('bag');
  await pick('.panel','穿戴');
  await snap('gear');
  await tap(p.locator('.panel .x'));
  await steps();
  await bar('伙伴');
  await snap('team');
  await tap(p.locator('.collection button[data-page=book]').first());
  await snap('book');
  await tap(p.locator('.collection .leave'));
  await steps();
  // Bring a real obstruction from the verge, leave it across the approach
  // and ignite an oil crate from above. A free cast never charges the purse.
  if(!touch){
    const stone=(await field()).cargo.find(o=>o.id==='cut');
    await walkTo(p,false,stone.at[0],stone.at[2]-1.12);
    await steps();
    await use();await steps();
    assert.equal((await snap('stone')).held,stone.id);
    await walkTo(p,false,1.4,10.6);
    await steps();
    await use();await steps();
    assert.equal((await snap('obstacle')).held,null);
    assert.doesNotMatch(await p.locator('.toasts').innerText(),/转身选落点/);
    const block=(await field()).cargo.find(o=>o.id===stone.id);
    assert.ok(block.at[0]<3 && block.at[2]>8);
    await bar('俯视');
    await steps();
    const oil=(await field()).cargo.find(o=>o.id==='lamp');
    const project=at=>p.evaluate(at=>__act.view.project(at),at);
    const coins=()=>p.evaluate(()=>__act.world.state.wallet.gold);
    const money=await coins();
    await palette('元素');
    await pick('.elements','引火');
    await steps();
    await click(...await project(oil.at));
    await steps();
    assert.ok((await snap('blaze')).pools.includes('blaze'));
    assert.equal((await field()).cargo.some(o=>o.id==='lamp'),false);
    assert.equal(await coins(),money);
    for(const [id,kind] of [['post1','松木连弩'],['post6','远射重弩']]){
      const at=await p.evaluate(id=>__act.level.spots.find(s=>s.id===id).at,id);
      await click(...await project(at));
      await tap(p.locator('.choice button[data-i][aria-label^="'+kind+' "]').first());
      await steps();
    }
    assert.equal(await p.evaluate(()=>__act.mods.find(m=>m.id==='line').placements().length),2);
    await snap('line');
    await bar('开战');
    await p.waitForFunction(()=>__act.mods.find(m=>m.id==='waves').intermission,null,{timeout:180000});
    await snap('clear');
  }
  assert.deepEqual(results.errors,[]);
}finally{
  await fs.writeFile(path.join(out,'field.json'),JSON.stringify(results,null,2)+'\n');
  await browser.close();
}
