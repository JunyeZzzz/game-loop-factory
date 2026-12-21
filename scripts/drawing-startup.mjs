// Cold loads of a rehearsal served by the same local static host. Exercise real
// input, count the nested document only once, keep each run in a new context.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { digest } from './review-receipt.mjs';
import { rehearsals } from './scene-study.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const [entry, file] = process.argv.slice(2), root = new URL(entry);
assert.ok(['localhost', '127.0.0.1'].includes(root.hostname));
const baseline = process.argv.includes('--baseline');
const read = async path => (await fetch(new URL(path, root))).json();
const { runtime } = await read('play/build.json');
const work = digest(await read('play/levels/companion.json'));
assert.equal(work, digest((await rehearsals()).companion));
const network = { offline: false, latency: 100, downloadThroughput: 1250000, uploadThroughput: 500000 };
const viewport = { width: 1120, height: 720 };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const record = { runtime, work, browser: browser.version(), viewport, network, runs: [] };

async function check(kind) {
  const page = await browser.newPage({ viewport }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) errors.push(r.url()); });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', network);
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(1500);
    const t = window.timings = {};
    function observe() {
      const a = window.__act;
      const now = Math.round(performance.now());
      if (a?.ready) {
        t.ready ??= now;
        if (a.steps > 0 && !document.querySelector('#curtain.on')) t.uncovered ??= now;
        if (window.startAt && Math.hypot(...a.ch.feet.map((x, i) => x - window.startAt[i])) > .04) t.moved ??= now;
        if (a.view.drawing.active === 'cel' && a.view.drawing.calls > 0) t.art ??= now;
      }
      requestAnimationFrame(observe);
    }
    requestAnimationFrame(observe);
  });
  const url = new URL({
    plain: 'play/?level=companion&trial=1&art=plain&drawing=original',
    cel: '?level=companion&drawing=cel',
    gallery: '?level=companion&drawing=cel&compare=1&take=companion-action',
  }[kind], root);
  await page.goto(url.href, { waitUntil: 'commit' });
  if (kind === 'gallery') {
    await page.waitForFunction(() => document.querySelectorAll('#cards img').length === 4);
    await page.evaluate(async () => {
      await Promise.all(Array.from(document.querySelectorAll('#cards img'), img => img.decode()));
      timings.photos = Math.round(performance.now());
    });
  }
  if (kind !== 'gallery' || baseline) {
    if (kind !== 'plain') await page.waitForFunction(() => document.querySelector('iframe')?.contentWindow?.__act?.ready);
    const game = page.frames().find(f => f.url().includes('/play/'));
    await game.waitForFunction(() => timings.uncovered);
    await game.evaluate(() => {
      window.focus();
      window.startAt = __act.ch.feet.slice();
      timings.press = Math.round(performance.now());
    });
    await page.keyboard.down('w');
    await game.waitForFunction(() => timings.moved);
    await page.keyboard.up('w');
    if (kind !== 'plain') await game.waitForFunction(() => timings.art);
    else assert.equal(await game.evaluate(() => __act.view.presentation.id), 'plain');
  } else {
    assert.equal(page.frames().some(f => f.url().includes('/play/')), false, '只看图时启动了游戏');
  }
  const frames = await Promise.all(page.frames().filter(f => f.url().startsWith(root.href)).map(f =>
    f.evaluate(() => ({ origin: performance.timeOrigin, timings,
      resources: performance.getEntriesByType('resource').map(e => [e.name.split('/').pop(), e.encodedBodySize]) }))));
  const resources = frames.flatMap(f => f.resources);
  const ms = Object.fromEntries(frames.flatMap(f => Object.entries(f.timings)
    .map(([key, t]) => [key, Math.round(t + (f.origin - frames[0].origin))])));
  const bytes = resources.reduce((sum, [, n]) => sum + n, 0);
  assert.ok(bytes && (kind === 'gallery' ? ms.photos : ms.moved));
  assert.deepEqual(errors, []);
  record.runs.push({ kind, ms, requests: resources.length, bytes });
  if (!record.large && kind === 'cel') record.large = resources.filter(([, size]) => size > 100000);
  console.log(kind, JSON.stringify(ms), resources.length, bytes);
  await page.close();
}
try {
  for (let i = 0; i < 3; i++) {
    await check('plain');
    await check('cel');
    if (!i) await check('gallery');
  }
  await fs.writeFile(file, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' });
} finally { await browser.close(); }
