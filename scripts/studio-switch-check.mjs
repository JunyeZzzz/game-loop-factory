// Reproduce a studio edit in a fresh browser context. No model requests, save
// fixtures or game commands. The browser probes only read the real level.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = new URL(process.argv[2] || 'http://127.0.0.1:4600/');
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
url.searchParams.set('p', 'beacon');
const out = process.argv[3];
if (out) await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const device of ['desktop', 'touch']) {
    if (process.argv[4] && process.argv[4] !== device) continue;
    const touch = device === 'touch';
    const viewport = touch ? { width: 390, height: 844 } : { width: 1360, height: 852 };
    const page = await browser.newPage({ viewport, isMobile: touch, hasTouch: touch });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
    page.setDefaultTimeout(30000);
    const press = (locator) => touch ? locator.tap() : locator.click();
    const shot = (name) => out && page.screenshot({ path: out + '/' + device + '-' + name + '.png' });
    const sw = (name) => page.getByRole('switch', { name });
    const bar = (name) => page.locator('.draftbar').getByRole('button', { name, exact: true });
    const frame = page.frameLocator('iframe.game');
    const parts = async () => {
      if (touch) await press(page.getByRole('tab', { name: /部件/ }));
    };
    const ready = async (plays) => {
      await page.waitForFunction((want) => {
        const w = document.querySelector('iframe.game')?.contentWindow;
        const a = w?.__act;
        return a?.steps > 5 && a.level.plays.join(',') === want && !w.document.querySelector('#curtain.on');
      }, plays);
      const state = await page.evaluate(() => {
        const a = document.querySelector('iframe.game').contentWindow.__act;
        return { modules: a.mods.map((m) => m.id), plays: a.plays.list.map((p) => p.id),
          slots: a.mods.find((m) => m.id === 'pets')?.readout().roster.map((u) => u.id) };
      });
      assert.equal(state.plays.join(','), plays);
      for (const id of ['line', 'waves', 'grow']) assert.equal(state.modules.includes(id), plays.includes('td'), id);
      assert.equal(state.modules.includes('pets'), plays.includes('pets'));
      assert.equal(await page.locator('select.nights, .nights select').count(), plays.includes('td') ? 1 : 0);
      console.log(device, plays, state.slots);
      return state;
    };
    try {
      await page.goto(url.href);
      await ready('td,pets');
      if (!touch) {
        // Leaving a detached trial must return to the solo map and save.
        await page.getByLabel('试哪一夜').selectOption('4');
        await page.waitForFunction(() => document.querySelector('iframe.game')?.contentWindow?.__act?.levelName === 'moonpass');
      }
      await parts();
      await press(sw('塔防'));
      assert.ok(await sw('捉宠养成').isDisabled());
      await press(sw('塔防'));
      assert.equal(await bar('保存').count(), 0);
      await press(sw('塔防'));
      await press(bar('保存'));
      await ready('pets');
      assert.ok(!new URL(await page.locator('iframe.game').evaluate((f) => f.src)).searchParams.has('trial'));
      assert.doesNotMatch(await page.locator('.hints').allInnerTexts().then((s) => s.join()), /多来一波/);
      assert.equal(await page.locator('.pchead').filter({ hasText: '成长与换区' }).count(), 0);
      await shot('solo');
      if (touch) await press(frame.locator('.touch-btn.talk'));
      else {
        await frame.locator('canvas').first().click({ position: { x: 55, y: 45 } });
        await page.keyboard.press('f');
      }
      const slot = 'glf-save:beacon:off:td';
      await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k))?.meta?.crew?.roster?.length, slot);
      const progress = await page.evaluate((k) => localStorage.getItem(k), slot);
      await page.reload();
      assert.deepEqual((await ready('pets')).slots, ['bank']);
      await parts();
      await press(sw('塔防'));
      await press(sw('捉宠养成'));
      await press(bar('保存'));
      await ready('td');
      assert.equal(await page.locator('.pchead').filter({ hasText: '捉住' }).count(), 0);
      await shot('towers');
      await press(bar('撤回'));
      assert.deepEqual((await ready('pets')).slots, ['bank']);
      await press(sw('塔防'));
      await press(bar('保存'));
      assert.deepEqual((await ready('td,pets')).slots, []);
      assert.equal(await page.evaluate((k) => localStorage.getItem(k), slot), progress);
      await shot('restored');
      assert.deepEqual(errors, []);
    } catch (e) {
      await shot('error');
      console.error(device, errors, (await page.locator('body').innerText()).slice(-500));
      throw e;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
