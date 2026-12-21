// SU.37. Make a separate, private static export. Never replace the bundled grove, accepted work or player saves.
// node scripts/art-study.mjs <new folder> [--valley [--models=path/catalog.json]]
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const out = process.argv[2];
if (!out) throw new Error('请给一个新目录');
const read = async (file) => JSON.parse(await fs.readFile(new URL('../docs/data/' + file, import.meta.url), 'utf8'));
const source = await read('acceptance/retry/again.glf.json');
const presentation = await read('art/shore.json');
const start = process.argv.includes('--valley') ? 'valley' : 'shore';
if (start === 'valley') presentation.style = start;
const catalog = process.argv.find(v => v.startsWith('--models='))?.slice(9);
if (catalog && start !== 'valley') throw Error('局部模型需要 --valley');
const props = catalog ? await (await import('./art-pack.mjs')).localProps(catalog) : [];
if (props.length) presentation.models = props.map(p => p.slot);
const camp = { ...source.game.camp, presentation };
// act-bundle cleans its target first. Refuse a pre-existing path, including the repository.
await fs.mkdir(out);
execFileSync(process.execPath, [fileURLToPath(new URL('./act-bundle.mjs', import.meta.url)), path.resolve(out), '--start=' + start], { stdio: 'inherit' });
await fs.writeFile(path.join(out, 'levels', start + '.json'), JSON.stringify(camp));
if (props.length) {
  for (const { slot, bytes } of props) await fs.writeFile(path.join(out, 'assets', 'kit-' + slot + '.glb'), bytes, { flag: 'wx' });
  const sources = Object.fromEntries(props.map(p => [p.slot, p.receipt]));
  await fs.writeFile(path.join(out, 'assets/credits.json'), JSON.stringify(sources, null, 2) + '\n', { flag: 'wx' });
}
