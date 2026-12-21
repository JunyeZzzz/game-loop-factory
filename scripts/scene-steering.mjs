// Run separately from the lock-on and hit test. A pair of free swings while
// strafing and dragging the camera. Controls are the only inputs to the scene.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const [entry, out] = process.argv.slice(2);
const url = new URL(entry);
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
url.search = new URLSearchParams({ level: 'motion', trace: 'cues', trial: '1', session: 'strafe' });
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 950, height: 610 } });
  await page.goto(url.href);
  await page.waitForFunction(() => window.__act?.steps > 6 && !document.querySelector('#curtain.on') &&
    __act.view.presentation.pack === 'ready' && __act.cues);
  await page.mouse.move(530, 275);
  await page.mouse.down();
  const sample = await page.evaluateHandle(() => {
    const swings = [], start = __act.steps;
    let last, snap;
    function watch() {
      const { cam, cb, ch, steps } = __act, a = cb.hero.act;
      if (a?.kind === 'swing' && a !== last && ch.anim.fight?.phase === 'active') {
        const [x, , z] = cam.aimRay().dir;
        swings.push({ step: a.step, facing: a.yaw, ray: Math.atan2(x, z), strafe: a.strafe ?? false,
          at: ch.feet.slice(), when: steps - start });
        last = a;
        snap ??= document.querySelector('#view').toDataURL('image/jpeg', 0.93);
      }
      if (swings.length < 2 && steps - start < 360) requestAnimationFrame(watch);
    }
    requestAnimationFrame(watch);
    return { swings, get snap() { return snap; }, runtime: __act.build.runtime };
  });
  await page.keyboard.down('d');
  await page.keyboard.press('j');
  await page.waitForFunction(s => s.swings.length === 1, sample);
  await page.mouse.move(360, 275);
  await page.keyboard.press('j');
  await page.waitForFunction(s => s.swings.length >= 2, sample);
  await page.keyboard.up('d');
  await page.mouse.up();
  const { swings, snap, runtime } = await sample.jsonValue();
  assert.ok(swings.every(s => s.strafe && Math.abs(s.facing - s.ray) < 0.03));
  assert.ok(Math.abs(swings[1].ray - swings[0].ray) > 0.25);
  assert.ok(Math.hypot(...swings[0].at.map((v, i) => swings[1].at[i] - v)) > 0.3);
  await fs.writeFile(path.join(out, 'steering.json'), JSON.stringify({ runtime, swings }, null, 2) + '\n');
  await fs.writeFile(path.join(out, 'strafe.jpg'), Buffer.from(snap.split(',')[1], 'base64'));
  console.log('横移转镜', swings.map(s => [s.ray, s.facing]));
} finally { await browser.close(); }
