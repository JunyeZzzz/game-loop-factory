// Re-run six complete input traces. A failed run never becomes a published screenshot.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sceneGaps } from './scene-review.mjs';
import { rehearsals } from './scene-study.mjs';
import { digest } from './review-receipt.mjs';

const [entry, temp, out] = process.argv.slice(2);
const base = new URL(entry);
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const runtime = (await (await fetch(new URL('play/build.json', base))).json()).runtime;
const works = await rehearsals();
const checks = [];
await fs.mkdir(out);
for (const edition of ['coast','lunar']) {
  for (const [scene, image] of Object.entries({ motion: 'hit', companion: 'zoom', defense: 'tower' })) {
    const device = (edition === 'coast') !== (scene === 'companion') ? 'desktop' : 'touch';
    const folder = path.join(temp, 'r-' + edition + '-' + scene);
    const url = new URL('play/', base);
    url.search = new URLSearchParams({ art: edition, session: 'ed' + edition, trial: '1' });
    if (!process.argv.includes('--collect')) {
      execFileSync(process.execPath, [fileURLToPath(new URL('scene-check.mjs', import.meta.url)), url.href, folder, scene, device], { stdio: 'inherit' });
    }
    const record = JSON.parse(await fs.readFile(path.join(folder, 'scenes.json'), 'utf8'));
    const run = record.scenes[scene][device];
    assert.equal(run.edition, edition);
    assert.equal(run.device, device);
    assert.deepEqual(sceneGaps({ scene, work: digest(works[scene]), runtime }, run), []);
    checks.push(run);
    await fs.copyFile(path.join(folder, scene + '-' + device + '-' + image + '.jpg'), path.join(out, scene + '-' + edition + '-action.jpg'));
  }
}
await fs.writeFile(path.join(out, 'checks.json'), JSON.stringify({ runtime, checks }, null, 2) + '\n');
