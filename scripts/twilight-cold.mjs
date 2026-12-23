// Compare two fresh builds on the same host. Time from navigation until
// a real W input moves the hero, including the title card and shader work.
// Use separate browser contexts. Never seed saves, alter the clock or bypass art.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const { chromium }=createRequire(import.meta.url)('playwright');
const [base,out,n='3',profile='net']=process.argv.slice(2);
const url=new URL(base);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && out);
assert.ok(['net','local','fallback','offline-art','offline-nav'].includes(profile));
assert.ok(Number.isInteger(+n) && +n>0);
url.searchParams.set('level','twilight');
const args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args});
const network={offline:false,latency:100,downloadThroughput:1250000,uploadThroughput:500000};
const viewport={width:920,height:560};
const results=[];
await fs.mkdir(out,{recursive:true});
try {
  for(let i=1;i<=+n;i++) {
    const p=await browser.newPage({viewport,deviceScaleFactor:.7});
    p.setDefaultTimeout(85000);
    const errors=[];
    p.on('pageerror',err=>errors.push(err.message));
    p.on('response',r=>{
      if(r.status()>=400 && !r.url().endsWith('favicon.ico'))errors.push(r.url());
    });
    const client=await p.context().newCDPSession(p);
    await client.send('Network.enable');
    if(profile==='net') await client.send('Network.emulateNetworkConditions',network);
    if(profile==='offline-nav')await p.route('**/*-nav-*.bin*',route=>route.abort());
    if(profile==='fallback')await p.route('**/runtime.bin*',route=>route.abort());
    if(profile==='offline-art')await p.route('**/*.glb*',route=>route.abort());
    await p.addInitScript(()=>{
      performance.setResourceTimingBufferSize(1200);
      const t=window.measureEntry={},now=()=>Math.round(performance.now());
      function frame(){
        const a=window.__act;
        if(a?.ready){
          if(!t.ready){
            let meshes=0;
            a.view.scene.traverse(o=>meshes+=!!o.isMesh);
            Object.assign(t,{ready:now(),meshes,start:[...a.ch.feet]});
          }
          if(a.steps>0 && !document.querySelector('#curtain.on'))t.visible??=now();
          if(t.press && Math.hypot(t.start[0]-a.ch.feet[0],t.start[2]-a.ch.feet[2])>.05)t.moved??=now();
          if(a.view.drawing?.calls>0)t.art??=now();
        }
        if(!t.moved)requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
    await p.goto(url.href,{waitUntil:'commit'});
    await p.waitForFunction(()=>window.measureEntry.visible);
    await p.evaluate(()=>{window.measureEntry.press=Math.round(performance.now());});
    await p.keyboard.down('w');
    await p.waitForFunction(()=>window.measureEntry.moved);
    await p.keyboard.up('w');
    const record=await p.evaluate(()=>{
      let afterMeshes=0;
      const view=window.__act.view;
      view.scene.traverse(o=>afterMeshes+=!!o.isMesh);
      const res=performance.getEntriesByType('resource').map(r=>[
        new URL(r.name).pathname.split('/act/').at(-1),Math.round(r.startTime),Math.round(r.responseEnd),r.encodedBodySize,r.transferSize,r.initiatorType
      ]);
      return {...window.measureEntry,drawing:view.drawing,nav:__act.cb.nav.stats,afterMeshes,layout:view.drawing?.active,stream:view.residency?.(),
        count:res.length,bytes:res.reduce((a,r)=>a+r[3],0),res};
    });
    results.push(record);
    console.log(JSON.stringify({...record,res:undefined,errors}));
    if(i===1)await p.screenshot({path:out+'/moved.jpg',quality:91});
    await p.context().close();
    assert.deepEqual(errors,[]);
    if(record.stream){
      if(profile==='fallback')assert.ok(record.res.some(r=>r[0]==='main.js'));
      else assert.ok(record.res.some(r=>r[0]==='runtime.bin' && r[3]>0));
      if(record.nav) {
        if(profile==='offline-nav') {
          assert.equal(record.nav.restored,0);
          assert.ok(record.nav.generated>0);
        } else if(record.res.some(r=>r[0].includes('-nav-'))) {
          assert.equal(record.nav.generated,0);
          assert.ok(record.nav.restored>0);
        }
      }
      assert.ok(record.stream.created.length>0 && record.stream.created.length<record.stream.roster);
      assert.ok(record.stream.bodies<record.stream.roster);
      assert.equal(record.stream.labels,0);
      assert.ok(record.stream.scenery<record.stream.total);
      if(profile!=='offline-art') {
        assert.ok(record.stream.zones[0]>0 && record.stream.zones[0]<record.stream.zones[1]);
        assert.equal(record.layout,'cel');
      }
    }
  }
} finally {
  await browser.close();
  await fs.writeFile(out+'/timing.json',JSON.stringify({profile,network:profile==='net'?network:null,viewport,results},null,2));
}
