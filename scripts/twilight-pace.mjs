// Observe real inputs, animation frames and WebGL waits in one fresh session.
// No saved inventory, clock edits, camera overrides or actor moves from the test.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { walkTo } from './walk-to.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const [base,out,route='guard']=process.argv.slice(2);
const url=new URL(base);
assert.ok(['127.0.0.1','localhost'].includes(url.hostname) && out);
url.searchParams.set('level','twilight');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await browser.newPage({viewport:{width:920,height:560},deviceScaleFactor:.7});
p.setDefaultTimeout(90000);
const issues=[];
p.on('pageerror',e=>{issues.push(e.message);console.log(e.message)});
p.on('console',e=>{if(e.type()==='error'||e.type()==='warning')console.log(e.text().slice(0,200))});
const client=await p.context().newCDPSession(p);
await client.send('Network.enable');
await client.send('Network.emulateNetworkConditions',{offline:false,latency:100,downloadThroughput:1250000,uploadThroughput:500000});
await fs.mkdir(out,{recursive:true});
await p.addInitScript(()=>{
  performance.setResourceTimingBufferSize(1000);
  let stage='enter',prev=0;
  const time=()=>Math.round(performance.now());
  const t=window.pace={steps:{},frames:[],shaders:[],programs:[],long:[],nav:[]};
  t.begin=key=>{stage=key;t.steps[key]={start:time()}};
  t.begin(stage);
  addEventListener('pointerdown',()=>{t.steps[stage].press=time();},true);
  new PerformanceObserver(l=>{for(const e of l.getEntries())t.long.push([Math.round(e.startTime),Math.round(e.duration)])}).observe({type:'longtask'});
  const proto=WebGL2RenderingContext.prototype;
  const sources=new WeakMap(),source=proto.shaderSource;
  proto.shaderSource=function(shader,code){ sources.set(shader,code);return source.call(this,shader,code) };
  const attach=proto.attachShader,programs=new WeakMap();
  proto.attachShader=function(program,shader){
    const code=sources.get(shader)||'';
    if(!programs.has(program))programs.set(program,[]);
    programs.get(program).push(code.split('void main')[0].split('\n').filter(l=>l.startsWith('#define ')).slice(0,23));
    return attach.call(this,program,shader);
  };
  for(const k of ['linkProgram','getProgramInfoLog','getUniformLocation','getShaderInfoLog','getActiveUniform','getProgramParameter','useProgram','texImage2D']){
    const fn=proto[k];
    proto[k]=function(...args){
      if(k==='linkProgram')t.programs.push([stage,programs.get(args[0])]);
      const a=performance.now(),r=fn.apply(this,args);
      const d=Math.round(performance.now()-a);
      if(d>=8 || k==='linkProgram')t.shaders.push([stage,k,Math.round(a),d]);
      return r;
    };
  }
  const installed=new WeakSet();
  function frame(){
    const a=window.__act;
    if(a?.ready){
      t.ready??=time();
      const hub=a.cb.nav;
      if(!installed.has(hub)){
        installed.add(hub);
        const get=hub.for;
        hub.for=function(...args){
          const s=time(),m=get.apply(this,args),d=time()-s;
          if(d>=2)t.nav.push([stage,s,d,args[0].radius,args[0].height]);
          return m;
        };
      }
      if(!document.querySelector('#curtain.on') && a.steps>0)t.visible??=time();
      if(a.view.drawing.calls>0)t.drawn??=time();
      const now=time(), step=t.steps[stage];
      if (step.press && !step.responded && stage.startsWith('post')) {
        const open = !!document.querySelector('.choice.deploy:not([hidden]),.choice.fort:not([hidden])');
        if (open !== stage.endsWith('-build')) step.responded = now-step.press;
      }
      if(prev)t.frames.push([stage,now,now-prev,a.steps,a.cb.arrows.length,a.cb.foes.filter(f=>!f.dormant&&!f.gone).length]);
      prev=now;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
});
const begin=k=>p.evaluate(k=>window.pace.begin(k),k);
const frames=n=>p.evaluate(async n=>{while(n-->0)await new Promise(requestAnimationFrame)},n);
async function end(name,snap=false){
  const data=await p.evaluate(name=>{
    const t=window.pace, step=t.steps[name],end=Math.round(performance.now());
    const list=t.frames.filter(r=>r[0]===name).map(r=>r[2]).sort((a,b)=>a-b);
    const q=n=>list[Math.floor((list.length-1)*n)]||0;
    const shaders=t.shaders.filter(r=>r[0]===name);
    return Object.assign(step,{end,ms:end-step.start,n:list.length,median:q(.5),p95:q(.95),max:q(1),
      links:shaders.filter(r=>r[1]==='linkProgram').length,gl:shaders.reduce((s,r)=>s+r[3],0),
      nav:t.nav.filter(r=>r[0]===name).reduce((s,r)=>s+r[2],0),hp:__act.cb.hero.hp});
  },name);
  console.log(name,JSON.stringify(data));
  if(snap)await p.screenshot({path:out+'/'+name+'.jpg',quality:88});
}
const click=(root,label)=>p.locator(root+' button:not([data-peek])').filter({hasText:label}).first().click();
const mode=label=>click('.modebar',label);
async function build(id,name){
  const [x,y]=await p.evaluate(id=>{
    const a=__act,post=a.mods.find(m=>m.id==='line').targets().find(v=>v.id===id);
    return a.view.project(post.at);
  },id);
  await begin(id);
  await p.mouse.click(x,y);
  await p.locator('.choice.deploy, .choice.fort').waitFor({state:'visible'});
  await frames(1);await end(id);
  const pictures=await p.locator('.choice .fort-model').evaluateAll(list=>list.map(c=>
    c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3 && v>0)));
  assert.ok(pictures.length>=6 && pictures.every(Boolean),'布防预览应有实图');
  if (route==='cards' && id==='post1') await p.screenshot({path:out+'/cards.jpg',quality:91});
  await begin(id+'-build');
  await p.locator('.choice [data-i][aria-label^="'+name+' "]').first().click();
  await p.waitForFunction(id=>__act.mods.find(m=>m.id==='line').placements().some(o=>o.spot===id),id,{timeout:9000});
  await frames(3);await end(id+'-build',true);
}
try{
  await p.goto(url.href,{waitUntil:'commit'});
  await p.waitForFunction(()=>window.pace.visible);
  const origin=await p.evaluate(()=>[...__act.ch.feet]);
  await p.keyboard.down('w');
  await p.waitForFunction(([x,,z])=>Math.hypot(__act.ch.feet[0]-x,__act.ch.feet[2]-z)>.05,origin);
  await p.keyboard.up('w');
  await end('enter',true);
  await begin('walk');
  if(route==='road'){
    await p.keyboard.down('Shift');
    for(const [x,z] of [[-4,-4],[-9,-10],[-14,-14],[-18,-18],[-19,-24],[-17.1,-30.5]])await walkTo(p,false,x,z);
    await p.keyboard.press('f',{delay:165});
    await frames(5);
    assert.ok(await p.evaluate(()=>__act.world.bag.count('berry')===2));
    for(const [x,z] of [[-19,-24],[-18,-18],[-14,-14],[-9,-10],[-4,-4],[8.31,3.44]])await walkTo(p,false,x,z);
    await p.keyboard.up('Shift');
  } else await frames(10);
  await end('walk');
  await begin('plan');await mode('俯视');await frames(6);await end('plan');
  await build('post1','松木连弩');await build('post6','远射重弩');
  await begin('attack');await mode('开战');
  await p.waitForFunction(()=>__act.cb.arrows.length>0);
  await frames(5);await end('attack',true);
  await begin('battle');
  await frames(42);await end('battle',true);
  assert.ok(await p.evaluate(()=>__act.cb.hero.hp>0));
  assert.deepEqual(issues,[]);
  const status=await p.evaluate(()=>__act.cb.nav.stats);
  if (await p.evaluate(()=>!!__act.build?.routes?.twilight && __act.view.drawing.active==='cel')) {
    assert.ok(status?.restored>0 && status.generated===0,'首波前应复用发布时生成的导航');
    const late=await p.evaluate(()=>window.pace.programs.filter(([stage])=>stage!=='enter').map(([stage])=>stage));
    assert.deepEqual(late,[],'首动后跑图、布防与开战不应再链接着色程序');
  }
} catch(e) {
  issues.push(e.message);
  await p.screenshot({path:out+'/error.jpg'}).catch(()=>{});
  throw e;
} finally{
  const data=await p.evaluate(()=>({...window.pace,marks:performance.getEntriesByType('mark').map(e=>[e.name,Math.round(e.startTime)]),
    drawing:window.__act?.view.drawing,art:window.__act?.view.drawing.active,navStatus:window.__act?.cb.nav.stats,res:performance.getEntriesByType('resource').map(e=>[new URL(e.name).pathname.split('/act/').at(-1),Math.round(e.startTime),Math.round(e.responseEnd),e.encodedBodySize])}));
  await fs.writeFile(out+'/pace.json',JSON.stringify({...data,issues},null,2));
  await browser.close();
}
