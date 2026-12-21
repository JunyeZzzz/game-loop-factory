// A separate study build. Do not change public levels, entries or campaign saves.
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const out = process.argv[2];
if (!out) throw Error('node scripts/flower-study.mjs <新目录>');
const source = name => new URL(name, import.meta.url);
execFileSync(process.execPath, [fileURLToPath(source('scene-study.mjs')), out]);
await fs.copyFile(source('flower-index.html'), path.join(out, 'index.html'));
await fs.copyFile(source('flower-compare.html'), path.join(out, 'compare.html'));
await fs.cp(source('../docs/data/flowers/'), path.join(out, 'shots'), { recursive: true });
const json = async file => JSON.parse(await fs.readFile(path.join(out, file), 'utf8'));
const { runtime } = await json('play/build.json');
const measured = await json('shots/samples.json');
if (measured.runtime !== runtime) console.warn('试玩已更新。静态对照保留记录版本', measured.runtime);
console.log('花草六版', runtime);
