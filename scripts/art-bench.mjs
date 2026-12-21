// Run against a local export. Fresh contexts, one device, fixed spawn, all passes including shadows.
// node scripts/art-bench.mjs http://127.0.0.1:4600/ ./new-results
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = new URL(process.argv[2]), out = process.argv[3];
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
await fs.mkdir(out);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const samples = [], errors = [];
async function page() {
  const p = await browser.newPage({ viewport: { width: 1000, height: 650 }, deviceScaleFactor: 1 });
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', msg => {
    if (msg.type() === 'error' && !msg.location().url.includes('favicon.ico')) errors.push(msg.text().slice(0, 300));
  });
  return p;
}
try {
  for (const variant of ['plain', 'meadow', 'valley', 'low']) {
    const p = await page();
    const styled = variant === 'valley' || variant === 'low';
    const url = new URL(base);
    url.searchParams.set('art', styled ? 'valley' : variant);
    if (variant === 'low') url.searchParams.set('detail', 'low');
    await p.addInitScript(kit => {
      // Record the first uncurtained, ticking frame in the page, independent of Playwright round trips.
      requestAnimationFrame(function tick() {
        const a = window.__act;
        if (a?.steps > 0 && !document.querySelector('#curtain.on')) window.firstPlay ??= performance.now();
        if (a?.view.presentation.pack === 'ready') window.firstKit ??= performance.now();
        if (!window.firstPlay || (!window.firstKit && kit)) requestAnimationFrame(tick);
      });
    }, styled);
    await p.goto(url.href);
    await p.waitForFunction(kit => window.firstPlay && (!kit || window.__act.view.presentation.pack === 'ready'), styled);
    const sample = await p.evaluate(async () => {
      const scene = window.__act.view.scene, original = scene.onAfterRender, frames = [];
      return new Promise(resolve => {
        scene.onAfterRender = function (renderer, ...args) {
          original.call(this, renderer, ...args);
          frames.push(performance.now());
          if (frames.length < 16) return;
          scene.onAfterRender = original;
          const dt = frames.slice(4).map((t, i) => t - frames[i + 3]).sort((a, b) => a - b);
          const { calls, triangles, points } = renderer.info.render;
          const requests = performance.getEntriesByType('resource').filter(x => x.name.includes('/expedition.glb'));
          resolve({ playableMs: Math.round(window.firstPlay), packMs: Math.round(window.firstKit || 0),
            packRequests: requests.length, packBytes: requests[0]?.decodedBodySize || 0,
            medianMs: Math.round((dt[5] + dt[6]) / 2), calls, triangles, points });
        };
      });
    });
    assert.equal(sample.packRequests, styled ? 1 : 0);
    assert.ok(!styled || sample.packMs > 0);
    samples.push({ variant, ...sample });
    await p.screenshot({ path: path.join(out, variant + '.png') });
    console.log(variant, sample);
    await p.close();
  }
  assert.deepEqual(errors, []);
  await fs.writeFile(path.join(out, 'samples.json'), JSON.stringify(samples, null, 2) + '\n');
} finally { await browser.close(); }
