// SU.37. Make a separate, private static export. Never replace the bundled grove, accepted work or player saves.
// node scripts/art-study.mjs <new folder>
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const out = process.argv[2];
if (!out) throw new Error('请给一个新目录');
const read = async (file) => JSON.parse(await fs.readFile(new URL('../docs/data/' + file, import.meta.url), 'utf8'));
const source = await read('acceptance/retry/again.glf.json');
const presentation = await read('art/shore.json');
const camp = { ...source.game.camp, presentation };
// act-bundle cleans its target first. Refuse a pre-existing path, including the repository.
await fs.mkdir(out);
execFileSync(process.execPath, [fileURLToPath(new URL('./act-bundle.mjs', import.meta.url)), path.resolve(out), '--start=shore'], { stdio: 'inherit' });
await fs.writeFile(path.join(out, 'levels', 'shore.json'), JSON.stringify(camp));
