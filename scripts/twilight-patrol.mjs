// Disposable local browser. Use normal controls and inspect the resulting
// actors, guard and ground without editing simulation state or saves.
// node scripts/twilight-patrol.mjs http://127.0.0.1:3000/act/ /tmp/guard north
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {walkTo} from './walk-to.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const [base,out,route='north']=process.argv.slice(2);
const url=new URL(base);
const dispatch=route==='orders';
assert.ok(dispatch || route==='north');
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && out);
url.searchParams.set('level','twilight');
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const record={route,shots:[],errors:[]};
const p=await browser.newPage({viewport:{width:940,height:580},deviceScaleFactor:route==='north' ? .62 : .74});
p.setDefaultTimeout(65000);
p.on('pageerror',e=>{record.errors.push(e.message);console.error(e.message.slice(0,200));});
const steps=async(n=6)=>p.waitForFunction(k=>__act.steps>=k,await p.evaluate(()=>__act.steps)+n);
const key=k=>p.keyboard.press(k,{delay:85});
const go=async(x,z)=>{await walkTo(p,false,x,z);await steps();};
const click=(s,name)=>p.locator(s+' button:visible:not([data-peek])').filter({hasText:name}).first().click();
const bar=name=>click('.modebar',name);
const modal=name=>click('.choice',name);
const top=async()=>{
  if(await p.evaluate(()=>__act.modes.now.id==='body')){await bar('俯视');await steps(10);}
};
const body=async()=>{
  if(await p.evaluate(()=>__act.modes.now.id==='top')){await bar('回到主角');await steps(9);}
};
const sample=()=>p.evaluate(()=>{
  const a=__act,m=id=>a.mods.find(q=>q.id===id),w=m('waves'), l=m('line').readout(),f=m('field').readout();
  return {steps:a.steps,day:a.level.cycle,wave:w.readout().wave,mode:a.modes.now.id,held:f.held,
    hp:a.cb.hero.hp,guard:l.guard.hp,gold:a.world.state.wallet.gold,feet:a.ch.feet,
    pools:f.pools.map(q=>q.kind),patches:f.pools.map(q=>q.at),traps:l.put.filter(t=>t.kind==='tar'||t.kind==='oil').map(t=>t.at),rock:f.cargo.find(o=>o.id==='cut')?.at,
    units:m('pets').readout().roster.map(({name,post,at,hits,damage,rest,lv})=>({name,post,at,hits,damage,rest,lv})),
    forts:l.put.map(b=>b.kind),lost:l.lost,cleared:w.held};
});
async function shot(name) {
  await p.waitForTimeout(230);
  const q=await sample();
  await p.screenshot({path:path.join(out,name+'.jpg'),quality:92});
  record.shots.push({name,...q});
  console.log(name,q.steps,q.gold,q.guard,q.units.map(u=>[u.post,u.hits]),q.forts.join(','),q.pools.join(','));
  return q;
}
async function aim(site){
  const xy=await p.evaluate(site=>{
    const a=__act;
    const at=typeof site==='string' ? a.level.spots.find(o=>o.id===site).at : [site[0],a.level.groundAt(...site),site[1]];
    return a.view.project(at);
  },site);
  await p.mouse.click(...xy);
}
async function place(site,kind,label) {
  await top();await aim(site);
  await p.locator('.choice.deploy:visible').waitFor();
  if(label)await shot(label);
  const button=p.locator('.choice [data-i][aria-label*="'+kind+' "]').first();
  await button.waitFor();
  assert.ok(await button.isEnabled(),await button.getAttribute('aria-label'));
  await button.click();
  await steps();
}
async function deploy(site,day) {
  await bar('伙伴');
  await p.locator('.collection:visible .dispatch').first().waitFor();
  await shot('orders-'+day);
  await click('.collection','派去驻守');
  await steps();
  await shot('pick-'+day);
  await aim(site);await steps(8);
  assert.equal((await sample()).units[0].post,site);
  if(day===1){
    await aim(site);
    await modal('更换哨位');await steps();
    await bar('取消派驻');await steps();
    assert.equal((await sample()).units[0].post,site);
    await aim(site);await modal('更换哨位');await steps();
    await aim('post2');await steps();
    assert.equal((await sample()).units[0].post,'post2');
  }
}
async function moveStone(day) {
  await body();
  await go(6.3,5.1);await go(5.65,9.9);await go(4.32,10.86);
  await key('f');await steps();
  assert.equal((await shot('carry-'+day)).held,'cut');
  await go(1.6,10.65);
  await key('f');await steps();
  const dropped=await shot('drop-'+day);
  assert.ok(!dropped.held && dropped.rock[0]<2.8);
  await go(5.5,10.2);await go(5.6,5.25);
}
try {
  await p.goto(url.href);
  await p.waitForFunction(()=>window.__act?.steps>14 && !document.querySelector('#curtain.on'),null,{timeout:110000});
  // The page can boot from a packed runtime even when the adjacent
  // source files have changed. Check the loaded world before a long run.
  record.preflight=await p.evaluate(()=>{
    const {build,phys,mods}=__act;
    const [x,y,z]=mods.find(m=>m.id==='field').readout().cargo.find(c=>c.id==='cut').at;
    const ray=[[x,y+3,z],[0,-1,0],6];
    return {built:build?.built,version:build?.commit,dirty:build?.dirty,
      ordinary:phys.ray(...ray)?.tag,spell:phys.groundRay?.(...ray)?.tag};
  });
  assert.equal(record.preflight.ordinary,'cargo');
  assert.equal(record.preflight.spell,'ground','重建运行包，确认施法瞄准地面再继续');
  const start=await shot('start');
  assert.equal(start.units.length,0);
  const origin=await p.evaluate(()=>{window.originalScene=__act.view.scene;return performance.timeOrigin;});
  await key('f');await modal('往返');await steps(17);
  await go(106,1.62);await key('f');await modal('草灵');await steps();
  await bar('回营');await steps(18);
  assert.equal((await shot('friend')).units.length,1);
  for(let day=1;day<=3;day++){
    await moveStone(day);
    const post=dispatch && day===2?'post5':'post2';
    if(dispatch)await deploy(day===1?'post4':post,day);
    else await place(post,'草灵','station-'+day);
    const held=await shot('ready-'+day);
    assert.equal(held.units[0].post,post);
    if(day===1){
      await place('post6','松木连弩');
      await place([0,7.5],'霜冻阵');
    }else if(day===2){
      await place('post3','远射重弩');
      if((await sample()).gold>=39)await place('post7','远射重弩');
    }else{
      await place([0,4.1],'火油阵');
      if((await sample()).gold>=39)await place('watch-3','远射重弩');
    }
    await bar('元素');await modal('泼水');await steps();
    const water=[0,day===3?(dispatch?10.8:11.3):8.5];
    await aim(water);await steps(22);
    const wall=await shot('frozen-'+day);
    assert.ok(wall.pools.includes('ice'), JSON.stringify({water,patches:wall.patches,traps:wall.traps}));
    const at=wall.patches.find((_,i)=>wall.pools[i]==='ice');
    assert.ok(Math.hypot(at[0]-water[0],at[2]-water[1])<.3,'元素落点偏离鼠标');
    if(dispatch && day===1){
      await p.waitForFunction(()=>__act.mods.find(m=>m.id==='field').cooldown===0);
      await bar('元素');await modal('引火');await steps();await aim(water);await steps(34);
      assert.ok((await shot('melt')).pools.includes('water'));
      await p.waitForFunction(()=>__act.mods.find(m=>m.id==='field').cooldown===0);
      await bar('元素');await modal('落雷');await steps();await aim(water);await steps(3);
      assert.ok(await p.evaluate(()=>__act.mods.find(m=>m.id==='field').readout().pools.some(o=>o.charge>0)));
      await shot('thunder');
    }
    await bar('开战');
    for(let wave=1;wave<=3;wave++){
      await steps(125);
      await shot('fight-'+day+'-'+wave);
      await p.waitForFunction(w=>{
        const m=__act.mods, a=m.find(o=>o.id==='waves');
        return m.some(o=>o.lost) || a.readout().wave===w && (a.intermission||a.held);
      },wave,{timeout:270000});
      const end=await shot('night-'+day+'-'+wave);
      assert.ok(!end.lost);
      if(wave===3)break;
      if(day===1 && wave===2)await place('post1','远射重弩');
      if(day===2 && wave===1 && end.gold>=39)await place('watch-1','远射重弩');
      await bar('下一波');
    }
    await bar('战报');
    await p.locator('.panel:visible').waitFor();
    await shot('report-'+day);
    await click('.panel','回营整备');
    await p.waitForFunction(i=>__act.level.cycle===i,day,{timeout:100000});
    await steps(14);
    assert.ok(await p.evaluate(t=>performance.timeOrigin===t && __act.view.scene===window.originalScene,origin));
    await shot('home-'+day);
  }
  assert.deepEqual(record.errors,[]);
  record.passed=true;
}catch(e){
  await shot('stopped').catch(()=>{});
  console.error((await p.locator('body').innerText()).slice(-650));throw e;
}finally{
  await fs.writeFile(path.join(out,'result.json'),JSON.stringify(record,null,2)+'\n');
  await browser.close();
}
