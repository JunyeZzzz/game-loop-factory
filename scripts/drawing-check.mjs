// Check one continuous sequence per new technique. The fixed, colour-independent
// comparison is recorded separately in drawing-sample.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { drawingGaps } from './scene-review.mjs';
import { rehearsals } from './scene-study.mjs';
import { digest } from './review-receipt.mjs';

const [entry, samples, temp, out] = process.argv.slice(2);
const root = new URL(entry);
assert.ok(['127.0.0.1','localhost'].includes(root.hostname));
const read = async file => JSON.parse(await fs.readFile(file,'utf8'));
const report = await read(path.join(samples,'samples.json'));
const works = await rehearsals();
assert.equal(report.runtime,(await (await fetch(new URL('play/build.json',root))).json()).runtime);
report.checks = [];
const images = [];
const collect = process.argv.includes('--collect');
if (!collect) await fs.mkdir(temp, { recursive: true });
for (const [id,level,device,shot] of [['cel','defense','desktop','tower'],['ink','motion','desktop','hit'],['pixel','companion','touch','trained']]) {
  const folder=path.join(temp,id+'-'+level);
  const url=new URL('play/',root);
  url.search=new URLSearchParams({art:'valley',drawing:id,trial:'1',session:'styles'});
  if (!collect) execFileSync(process.execPath,[
    fileURLToPath(new URL('scene-check.mjs',import.meta.url)),url.href,folder,level,device
  ], {stdio:'inherit'});
  const run=(await read(path.join(folder,'scenes.json'))).scenes[level][device];
  assert.equal(run.work,digest(works[level]));
  assert.equal(run.drawing.active,id);
  report.checks.push(run);
  images.push([path.join(folder,level+'-'+device+'-'+shot+'.jpg'),level+'-action.jpg']);
}
assert.deepEqual(drawingGaps(report),[]);
await fs.mkdir(out);
for (const { level,id,low } of report.samples) {
  if (!low) {
    const name=level+'-'+id+'.jpg';
    images.push([path.join(samples,name),name]);
  }
}
for (const [file,name] of images) await fs.copyFile(file,path.join(out,name));
await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');
console.log('画风对照记录版本',digest(report));
