// Exercise the same physical inputs against the actual camera and visible
// hand. No movement by world coordinates and no edits to player state.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { digest } from './review-receipt.mjs';
import { rehearsals } from './scene-study.mjs';
import { whiteboxGaps } from './scene-review.mjs';

const { chromium }=createRequire(import.meta.url)('playwright');
const root=new URL(process.argv[2]), out=process.argv[3];
assert.ok(['localhost','127.0.0.1'].includes(root.hostname));
const runtime=(await (await fetch(new URL('play/build.json',root))).json()).runtime;
const work=digest((await rehearsals()).motion);
assert.equal(digest(await (await fetch(new URL('play/levels/motion.json',root))).json()),work);
await fs.mkdir(out);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const reference=process.argv.includes('--reference');
const controls={runtime,work,runs:[]};
async function check(id) {
  const page=await browser.newPage({viewport:{width:960,height:540}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&!m.location().url.includes('favicon'))errors.push(m.text().slice(0,220));});
  const url=new URL('play/',root);
  const plain = id === 'plain';
  url.search=new URLSearchParams({level:'motion',art:plain?'plain':'valley',trial:'1',session:'controls',trace:'cues',drawing:plain?'original':id});
  await page.goto(url.href);
  await page.waitForFunction(id=>window.__act?.steps>10 && !document.querySelector('#curtain.on') &&
    (id==='plain' ? __act.view.presentation.id==='plain' && __act.view.drawing.state==='off' :
      __act.view.drawing.active===id && __act.view.presentation.pack==='ready'),id);
  const wait=async n=>{
    const start=await page.evaluate(()=>__act.steps);
    await page.waitForFunction(n=>__act.steps>=n,start+n);
  };
  const observe=()=>page.evaluate(()=>{
    const {cam,view,ch,cb}=__act;
    const {dir,from}=view.ray(innerWidth/2,innerHeight/2);
    const enemy=view.project(cb.foes.find(f=>f.id==='spar').ch.feet);
    return {art:view.presentation.id,controller:[...cam.pos],pitch:cam.pitch,renderPitch:Math.asin(-dir[1]),dist:cam.dist,from,dir,enemy,feet:ch.feet};
  });
  const shot=name=>page.screenshot({path:path.join(out,id+'-'+name+'.jpg'),quality:90});
  const base=await observe();
  await page.mouse.move(330,230);await page.mouse.down();
  await page.mouse.move(330,334,{steps:3});await wait(6);
  const tilt=await observe();
  // This start is next to cover. The outward sweep hits a wall in the
  // standard camera too. Zoom in past that obstruction to test control.
  await page.mouse.wheel(0,125);await wait(12);
  const outward=await observe();
  for(let i=0;i<6;i++)await page.mouse.wheel(0,-125);
  await wait(9);
  const zoom=await observe();
  await page.mouse.move(330,230,{steps:3});await page.mouse.up();
  for(let i=0;i<5;i++)await page.mouse.wheel(0,125);
  await wait(18);
  console.log(id,'pitch',base.renderPitch,tilt.renderPitch,'zoom',zoom.dist);
  const run={id,base,tilt,outward,zoom};
  if(!plain&&id!=='original'&&!reference){
    // Record visible geometry in the actual scene draw, before any postprocess.
    await page.evaluate(()=>{
      const {view,ch}=__act, previous=view.scene.onAfterRender;
      const poses=window.__poses=[];
      view.scene.onAfterRender=function(...args){
        previous.apply(this,args);
        const pose=ch.anim.fight?.pose;
        if (!['guard','swing','heavy','roll'].includes(pose))return;
        const hand=this.getObjectByName('hand_r');
        if(!hand)return;
        let glove=false, sword=false;
        hand.traverseVisible(m=>{
          if (m.name==='pixelBlade'||(m.name==='blade'&&m.userData.finish)) sword=true;
          if (m.isMesh&&m.parent===hand&&m.geometry.attributes.color) glove=true;
        });
        poses.push({pose,glove,sword,at:hand.matrixWorld.elements.slice(12,15)});
      };
    });
    await page.keyboard.down('k');
    await page.waitForFunction(()=>__poses.some(s=>s.pose==='guard'));
    await shot('guard');await page.keyboard.up('k');await wait(16);
    await page.keyboard.press('j');
    await page.waitForFunction(()=>__act.cues.rendered.some(x=>x.fx==='arc'));
    await shot('swing');await page.waitForFunction(()=>!__act.cb.hero.act);
    await page.keyboard.press('l');
    await page.waitForFunction(()=>__poses.some(x=>x.pose==='roll'));
    await shot('roll');
    run.poses=await page.evaluate(()=>__poses);
    run.arc=await page.evaluate(()=>__act.cues.rendered.find(x=>x.fx==='arc'));
    console.log(id,run.poses.length,run.arc.bladeSamples);
  }
  assert.deepEqual(errors,[]);
  await page.close();
  controls.runs.push(run);
  await fs.writeFile(path.join(out,'controls.json'),JSON.stringify(controls,null,2)+'\n');
}
try {
  const ids=reference?['original','pixel']:['original','pixel','retro'];
  if(process.argv.includes('--suite'))ids.push('cel','ink','badlands');
  if(!reference)await check('plain');
  for(const id of ids)await check(id);
  if(!reference)assert.deepEqual(whiteboxGaps(controls, ids.slice(1)), []);
}finally{await browser.close();}
