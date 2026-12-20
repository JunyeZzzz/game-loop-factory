// SB.5c. Run against a local act-bundle: node scripts/healthbar-check.mjs http://127.0.0.1:4600/act/
// Call a real wave in a disposable game, then sample the WebGL canvas, not a mock HUD.
// The camera, interpolated positions and HP in the pixel checks are controlled fixtures.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = new URL(process.argv[2] || 'http://127.0.0.1:4600/act/');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname), '请用本地游戏页面');

function sample() {
  const { view, cb, ch, levelName } = window.__act;
  const canvas = document.querySelector('#view');
  const copy = document.createElement('canvas');
  const ctx = copy.getContext('2d', { willReadFrequently: true });
  const wave = cb.foes.filter(f => f.lane && !f.gone);
  if (wave.length < 3) throw Error('没有等到第一波');
  const hp = wave.map(f => f.hp);
  let checked = 0, maxDrift = 0;
  try {
    for (const [i, pos] of [[0, [0, 4, -25]], [1, [0, 38, 58]], [2, [0, 7, 103]]]) {
      const feet = new Map(wave.map((f, j) => [f, [(j - (wave.length - 1) / 2) * 5, 1, 39 - i]]));
      wave.forEach((f, j) => { f.hp = f.hpMax * [1, 0.45, 0.25][(i + j) % 3]; });
      view.render(ch, { pos, look: [0, 1, 39] }, 0, {
        feetOf: f => feet.get(f) || f.ch.feet, fromAbove: i === 1, roll: i === 2 ? 0.12 : 0,
      });
      copy.width = canvas.width; copy.height = canvas.height;
      ctx.drawImage(canvas, 0, 0);
      const dpr = canvas.height / canvas.clientHeight;
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const rgb = (x, y) => {
        const k = (y * canvas.width + x) * 4;
        return data[k] * 65536 + data[k + 1] * 256 + data[k + 2];
      };
      const back = 0x1e2228, red = 0xd94b3d;
      // The first snow wave rolls. A correct HUD above a sphere spinning
      // around its foot still looks detached. Check the real mesh as well.
      const spheres = [];
      if (levelName === 'snowpost') view.scene.traverseVisible(m => {
        if (m.geometry?.type === 'SphereGeometry') spheres.push(m.getWorldPosition(m.position.clone()));
      });
      for (const [f, [x, y, z]] of feet) {
        const mid = y + f.ch.T.height * (f.grow || 1) / 2;
        const [cx, cy] = view.project([x, mid, z]).map(n => n * dpr);
        const fail = message => { throw Error(`${f.id} @ ${i} (${cx}, ${cy}) ${message}`); };
        if (levelName === 'snowpost' && !spheres.some(p => Math.hypot(p.x - x, p.y - mid, p.z - z) < 1e-5)) fail('雪球滚离了球心');
        // Find the bottom edge above the projected body, then follow the actual outline.
        const col = Math.floor(cx);
        let bottom = Math.floor(cy);
        while (bottom > cy - 40 * dpr && rgb(col, bottom) !== back) bottom--;
        if (bottom <= cy - 40 * dpr) fail('身体上方找不到底框');
        let left = col, right = col, top = bottom;
        while (left > 0 && rgb(left - 1, bottom) === back) left--;
        while (right + 1 < canvas.width && rgb(right + 1, bottom) === back) right++;
        while (top > 0 && rgb(left, top - 1) === back) top--;
        const drift = Math.abs((left + right + 1) / 2 - cx);
        maxDrift = Math.max(maxDrift, drift);
        if (drift > 0.501 || right - left + 1 < 14 * dpr || bottom - top + 1 < 4 * dpr) fail('底框偏移或太小');
        const fill = Math.round((right - left + 1 - 2 * dpr) * f.hp / f.hpMax);
        for (let row = top - 1; row <= bottom + 1; row++) {
          for (let c = left - 1; c <= right + 1; c++) {
            const pixel = rgb(c, row);
            if (row < top || row > bottom || c < left || c > right) {
              if (pixel === red) fail('框外有红色');
              continue;
            }
            const ink = row >= top + dpr && row <= bottom - dpr && c >= left + dpr && c < left + dpr + fill;
            if (pixel !== (ink ? red : back)) fail('边框断开或血量不符');
          }
        }
        checked++;
      }
    }
  } finally {
    wave.forEach((f, j) => { f.hp = hp[j]; });
  }
  return { checked, maxDrift };
}

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const level of ['oasis', 'snowpost']) for (const touch of [false, true]) {
    const viewport = touch ? { width: 390, height: 844 } : { width: 1200, height: 720 };
    const page = await browser.newPage({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    url.searchParams.set('level', level);
    await page.goto(url.href);
    await page.waitForFunction(() => window.__act?.steps > 3 && !document.querySelector('#curtain.on'));
    const at = await page.evaluate(() => {
      const a = window.__act;
      return a.view.project(a.mods.flatMap(m => m.targets?.() || []).find(t => t.id === 'grow').at);
    });
    if (touch) await page.touchscreen.tap(...at); else await page.mouse.click(...at);
    const call = page.locator('.hud.choice button b').filter({ hasText: '提前叫下一波' }).first();
    if (touch) await call.tap(); else await call.click();
    await page.waitForFunction(() => window.__act.modes.now.id === 'body' && window.__act.cb.foes.some(f => f.lane && !f.gone && !f.aware));
    console.log(level, viewport, await page.evaluate(sample));
    if (touch) {
      await page.setViewportSize({ width: 844, height: 390 });
      await page.waitForFunction(() => document.querySelector('#view').width === 844 * 2);
      console.log(level, 'landscape', await page.evaluate(sample));
    }
    const toggle = page.locator('.modebar .go');
    for (const id of ['top', 'body']) {
      if (touch) await toggle.tap(); else await toggle.click();
      await page.waitForFunction(id => window.__act.modes.now.id === id, id);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally { await browser.close(); }
