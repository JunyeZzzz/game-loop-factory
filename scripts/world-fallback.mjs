// Network failure exercise against a local copy. Never change the player to simulate input.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = new URL(process.argv[2]);
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 850, height: 500 } });
  const failed = [], loaded = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', response => {
    if (response.ok() && /\.(bin|glb)$/.test(response.url())) loaded.push(new URL(response.url()).pathname.split('/').pop());
  });
  await page.route(/assets\/lunar\.(glb|bin)$/, route => {
    failed.push(route.request().url().split('/').pop());
    return route.abort();
  });
  await page.goto(new URL('play/?level=motion&session=fallback&trial=1&art=lunar', base).href);
  await page.waitForFunction(() => window.__act?.steps > 5 && __act.view.presentation.pack === 'fallback');
  const feet = () => page.evaluate(() => __act.ch.feet);
  const from = await feet();
  await page.keyboard.down('w');
  await page.waitForFunction(from => Math.hypot(...__act.ch.feet.map((v,i) => v - from[i])) > 1, from);
  await page.keyboard.up('w');
  const to = await feet();
  assert.equal(await page.evaluate(() => __act.view.presentation.pack), 'fallback');
  await page.locator('[data-look=open]').click();
  await page.locator('[data-look=coast]').click();
  await page.waitForFunction(() => __act.view.presentation.id === 'coast' && __act.view.presentation.pack === 'ready');
  assert.deepEqual(failed.sort(), ['lunar.bin','lunar.glb']);
  for (const name of ['coast.bin','coast.glb']) assert.ok(loaded.includes(name));
  assert.deepEqual(errors, []);
  const runtime = await page.evaluate(() => __act.build.runtime);
  await fs.writeFile(process.argv[3], JSON.stringify({ runtime, failed, from, to, loaded, errors }, null, 2) + '\n', { flag: 'wx' });
} finally {
  await browser.close();
}
