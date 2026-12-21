// Same real fixture export as the theme study. One GPU context while comparing.
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { photos } from './drawing-gallery.js';

const out = process.argv[2];
if (!out) throw Error('node scripts/drawing-study.mjs <新目录>');
const source = name => new URL(name, import.meta.url);
execFileSync(process.execPath, [fileURLToPath(source('scene-study.mjs')), out]);
await fs.copyFile(source('drawing-index.html'), path.join(out, 'index.html'));
const shots=path.join(out,'shots');
await fs.cp(source('../docs/data/suite/'),shots,{recursive:true});
const bundle=await build({entryPoints:[fileURLToPath(source('drawing-gallery.js'))],
  charset:'utf8',bundle:true,minify:true,format:'esm',write:false});
await fs.writeFile(path.join(out,'gallery.js'),bundle.outputFiles[0].text);
const read = async file => JSON.parse(await fs.readFile(path.join(out, file),'utf8'));
const { runtime } = await read('play/build.json');
if (runtime !== (await read('shots/report.json')).runtime) console.warn('实玩已更新，静态对照保留原记录版本');
// Draw the same comparison offline, including the game's actual synthesis
// code. No live game, storage or network needed to review a capture.
const html=await fs.readFile(source('drawing-index.html'),'utf8');
const style=html.slice(html.indexOf('<style>'),html.indexOf('</style>')+8);
const body=html.slice(html.indexOf('<dialog>')+8,html.lastIndexOf('</dialog>'));
const images={};
for(const key of photos())images[key]='data:image/jpeg;base64,'+(await fs.readFile(path.join(shots,key))).toString('base64');
const code=await build({
  stdin:{contents:"import {gallery} from './drawing-gallery.js';gallery(document.querySelector('#review'),null,window.shots)('companion-action')",
    resolveDir:fileURLToPath(source('.'))},format:'esm',charset:'utf8',minify:true,bundle:true,write:false,
});
const page=`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>玩法工坊 · 四套画风与声音</title>
${style}
<style>body{height:auto;background:#141d2c}#review{width:min(100%,1490px);margin:auto;padding:14px}section{background:#141d2c;top:0;padding:12px 0}#review>p{color:#c8dae2;margin:10px auto}h2{display:block}#subject{min-width:110px;flex:none}.settings{width:auto}</style>
<div id="review">${body}<p>按上方列表查看试刀、伙伴、守炉与装备。入队和弩台只试听提示音，不含背景音乐。截图记录了动作结果，手机画面来自浏览器模拟。</p></div>
<script>window.shots=${JSON.stringify(images)}</script><script type="module">${code.outputFiles[0].text}</script></html>`;
await fs.writeFile(path.join(out,'review.html'),page);
console.log('同一题材画风对照',runtime);
