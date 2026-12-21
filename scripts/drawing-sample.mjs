// Only local, isolated builds. A single live player sees every option at the same spot.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { DRAWINGS } from '../src/act/direction.js';
import { rehearsals } from './scene-study.mjs';
import { digest } from './review-receipt.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL(process.argv[2]), out = process.argv[3];
assert.ok(['localhost','127.0.0.1'].includes(root.hostname));
const runtime = (await (await fetch(new URL('play/build.json', root))).json()).runtime;
const works = await rehearsals();
await fs.mkdir(out);
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH, args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const viewport = {width:960,height:540}, errors = [];
const report = { runtime, browser:browser.version(), renderer:'SwiftShader', viewport, theme:'valley', samples:[], switches:[] };

async function record(level, low) {
  const page = await browser.newPage({viewport,deviceScaleFactor:1});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{
    if(m.type()==='error'&&!m.location().url.includes('favicon')) errors.push(m.text().slice(0,260));
  });
  const url = new URL('play/',root);
  url.search=new URLSearchParams({level,detail:low?'low':'normal',art:'valley',trial:'1',session:'drawings'});
  await page.goto(url.href);
  await page.waitForFunction(()=>window.__act?.steps>4 && __act.view.presentation.pack==='ready' && !document.querySelector('#curtain.on'));
  const work = digest(works[level]);
  assert.equal(digest(await (await page.request.get(new URL('levels/'+level+'.json',url).href)).json()),work);
  const initial = await page.evaluate(()=>__act.ch.feet);
  const switchArt = async id => {
    await page.evaluate(id=>{
      const picker=document.querySelector('.artbar select');
      picker.value=id; picker.dispatchEvent(new Event('change'));
    },id);
    await page.waitForFunction(id=>__act.view.drawing.active===id && __act.view.drawing.state==='ready',id);
  };
  for (const {id} of DRAWINGS) {
    await switchArt(id);
    const r = await page.evaluate(async id=>{
      const {view,ch}=__act;
      const frame=()=>new Promise(resolve=>{
        const prev=view.scene.onAfterRender;
        view.scene.onAfterRender=function(renderer,...args){
          prev.call(this,renderer,...args);
          this.onAfterRender=prev;
          const {calls,triangles}=renderer.info.render;
          resolve({ms:performance.now(),calls,triangles});
        };
      });
      await frame();let t=(await frame()).ms;
      const frames=[];
      for (let j=0;j<8;j++){
        const f=await frame();
        const {calls,triangles}=id==='original'?f:view.drawing;
        frames.push([Math.round((f.ms-t)*10)/10,calls,triangles]);t=f.ms;
      }
      const bytes=performance.getEntriesByType('resource').find(e=>e.name.includes('drawing-'+id+'.glb'))?.decodedBodySize || 0;
      const { width, height, articulated, steppedParts, adorned, weaponArt }=view.drawing;
      return { theme:view.presentation.id,at:ch.feet, fov:view.camera.fov, articulated:!!articulated,steppedParts,adorned,weaponArt,width:width||innerWidth,height:height||innerHeight,bytes,frames };
    },id);
    assert.equal(r.theme,'valley');assert.deepEqual(r.at,initial);
    assert.equal(r.bytes>0,id!=='original');
    assert.deepEqual(errors,[]);
    if (!low) await page.screenshot({path:path.join(out,level+'-'+id+'.jpg'),quality:92});
    const median=i=>r.frames.map(f=>f[i]).sort((a,b)=>a-b)[3];
    const sample={id,level,work,low,...r,ms:median(0),calls:median(1),triangles:median(2)};
    report.samples.push(sample);
    console.log(level,id,low,sample.ms,sample.calls,sample.triangles);
  }
  if (level==='motion') {
    for (const id of process.argv.includes('--suite') ? DRAWINGS.slice(1).map(d=>d.id) : ['pixel','retro']) {
      await switchArt(id);
      for (const theme of ['coast','plain','lunar','valley']){
        const expect=theme==='plain'?'original':id;
        await page.locator('[data-look=open]').click();
        await page.locator('[data-look='+theme+']').click();
        await page.waitForFunction(({theme,expect})=>{
          const {presentation:p,drawing:d}=__act.view;
          return p.id===theme && (theme==='plain'||p.pack==='ready') && d.active===expect;
        },{theme,expect});
        const current=await page.evaluate(()=>({id:__act.view.drawing.id,active:__act.view.drawing.active,feet:__act.ch.feet}));
        assert.equal(current.id,id);assert.deepEqual(current.feet,initial);
        report.switches.push({theme,low,...current});
      }
    }
    await switchArt('original');
    assert.equal(await page.evaluate(()=>__act.view.presentation.id),'valley');
  }
  await page.close();
}
try {
  for(const low of [false,true]) for(const level of ['motion','companion','defense']) await record(level,low);
  assert.deepEqual(errors,[]);
  await fs.writeFile(path.join(out,'samples.json'),JSON.stringify(report)+'\n');
} finally { await browser.close(); }
