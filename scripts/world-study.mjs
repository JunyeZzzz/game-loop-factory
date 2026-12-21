// Reuse the real three-scene build, changing only the outer study page and evidence.
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const out = process.argv[2];
if (!out) throw Error('node scripts/world-study.mjs <新目录>');
const source = name => new URL(name, import.meta.url);
execFileSync(process.execPath, [fileURLToPath(source('scene-study.mjs')), out]);
await fs.copyFile(source('world-index.html'), path.join(out, 'index.html'));
await fs.cp(source('../docs/data/editions/'), path.join(out, 'shots'), { recursive: true });
const json = async file => JSON.parse(await fs.readFile(path.join(out, file), 'utf8'));
const { runtime } = await json('play/build.json');
const measured = await json('shots/samples.json');
if (measured.runtime !== runtime) console.warn('试玩已更新。对照保留记录版本', measured.runtime);
console.log('三段实玩与三套画风', runtime);
