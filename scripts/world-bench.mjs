// Run against a locally served world-study. Keep the same player and camera for all three looks.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = new URL(process.argv[2]), out = process.argv[3];
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const runtime = (await (await fetch(new URL('play/build.json', base))).json()).runtime;
assert.ok(runtime);
await fs.mkdir(out);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const viewport = { width: 896, height: 512 }, errors = [], runs = [];
const report = { runtime, browser: browser.version(), renderer: 'SwiftShader', viewport, dpr: 1, starts: [], runs };
function quantile(values, p = .5) {
  return values.slice().sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];
}

async function measure(level, low) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', res => {
    if (res.status() >= 400 && !res.url().includes('favicon')) errors.push(res.url());
  });
  await page.addInitScript(() => {
    function playable() {
      if (window.__act?.steps > 0 && !document.querySelector('#curtain.on')) window.playableMs = Math.round(performance.now());
      else requestAnimationFrame(playable);
    }
    requestAnimationFrame(playable);
  });
  const url = new URL('play/', base);
  url.search = new URLSearchParams({ level, art: 'valley', trial: '1', session: 'world-bench', detail: low ? 'low' : 'normal' });
  await page.goto(url.href);
  await page.waitForFunction(() => window.__act?.steps > 5 && !document.querySelector('#curtain.on'));
  report.starts.push({ level, low, id: 'valley', playableMs: await page.evaluate(() => window.playableMs) });
  const frames = {};
  const feet = await page.evaluate(() => __act.ch.feet);
  for (const id of ['valley','coast','lunar','lunar','coast','valley']) {
    await page.evaluate(id => {
      if (__act.view.presentation.id !== id) document.querySelector('[data-look="' + id + '"]').click();
    }, id);
    await page.waitForFunction(id => {
      const p = __act.view.presentation;
      return p.id === id && p.pack === 'ready';
    }, id);
    const sample = await page.evaluate(async id => {
      const { scene } = __act.view;
      const frame = () => new Promise(resolve => {
        const original = scene.onAfterRender;
        scene.onAfterRender = function(renderer, ...args) {
          original.call(this, renderer, ...args);
          this.onAfterRender = original;
          const { calls, triangles } = renderer.info.render;
          resolve({ ms: performance.now(), calls, triangles });
        };
      });
      await frame();
      let t = (await frame()).ms;
      const rows = [];
      for (let i = 0; i < 8; i++) {
        const { ms, calls, triangles } = await frame();
        rows.push([Math.round((ms - t) * 10) / 10, calls, triangles]);
        t = ms;
      }
      const source = id === 'valley' ? 'expedition' : id;
      const kit = performance.getEntriesByType('resource').find(e => e.name.includes('/' + source + '.glb'))?.decodedBodySize;
      return { rows, kit, feet: __act.ch.feet };
    }, id);
    assert.deepEqual(sample.feet, feet);
    assert.ok(sample.kit, 'missing kit ' + id);
    if (!low && !frames[id]) {
      await page.screenshot({ path: path.join(out, level + '-' + id + '.jpg'), quality: 91 });
    }
    if (!frames[id]) frames[id] = { level, low, id, kit: sample.kit, frames: [] };
    frames[id].frames.push(...sample.rows);
  }
  for (const sample of Object.values(frames)) {
    const col = n => sample.frames.map(r => r[n]);
    const row = { ...sample, calls: quantile(col(1)), triangles: quantile(col(2)), medianMs: quantile(col(0)), p95Ms: quantile(col(0), .95) };
    runs.push(row);
    console.log(level, low, row.id, row.calls, row.triangles, row.medianMs);
  }
  await page.close();
}
try {
  for (const low of [false,true]) for (const level of ['motion','companion','defense']) await measure(level, low);
  assert.deepEqual(errors, []);
  await fs.writeFile(path.join(out, 'samples.json'), JSON.stringify(report) + '\n');
} finally {
  await browser.close();
}
