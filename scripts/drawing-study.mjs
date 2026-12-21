// Same real fixture export as the theme study. One GPU context while comparing.
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const out = process.argv[2];
if (!out) throw Error('node scripts/drawing-study.mjs <新目录>');
const source = name => new URL(name, import.meta.url);
execFileSync(process.execPath, [fileURLToPath(source('scene-study.mjs')), out]);
await fs.copyFile(source('drawing-index.html'), path.join(out, 'index.html'));
await fs.cp(source('../docs/data/drawings/'), path.join(out, 'shots'), { recursive:true });
const read = async file => JSON.parse(await fs.readFile(path.join(out, file),'utf8'));
const { runtime } = await read('play/build.json');
if (runtime !== (await read('shots/report.json')).runtime) console.warn('实玩已更新，静态对照保留原记录版本');
console.log('同一题材画风对照',runtime);
