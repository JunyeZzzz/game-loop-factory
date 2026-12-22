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
    if (['desktop', 'touch'].includes(process.argv[4]) && process.argv[4] !== device) continue;
    const touch = device === 'touch';
    const viewport = touch ? { width: 390, height: 844 } : { width: 1360, height: 852 };
    const page = await browser.newPage({ viewport, isMobile: touch, hasTouch: touch });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
    page.setDefaultTimeout(process.argv.includes('--defences') ? 45000 : 30000);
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
        const cover = w?.document.querySelector('#curtain');
        return a?.steps > 5 && a.level.plays.join(',') === want && (!cover || w.getComputedStyle(cover).opacity === '0');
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
      if (process.argv.includes('--defences')) {
        // Run defence-drafts.mjs on the built studio first. Start from a
        // real import, confirm each change, then reopen the same work.
        const start = new URL('edit-search.html', url).href;
        const btn = name => page.getByRole('button', { name, exact: true });
        const revision = async (builds, drawing) => {
          await ready(builds === null ? 'pets' : 'pets,td');
          await page.waitForFunction(([count, style]) => {
            const a = document.querySelector('iframe.game')?.contentWindow?.__act;
            return a?.view.drawing.active === style && (a.level.line?.builds.length ?? null) === count;
          }, [builds, drawing]);
        };
        await page.goto(start);
        await revision(null, 'cel');
        const work = page.url();
        if (touch) await press(page.getByRole('tab', { name: /说一句/ }));
        for (const [text, builds, drawing] of [
          ['加塔防', 2, 'cel'], [touch ? '去掉防御设施' : '去掉塔', 0, 'cel'],
          [touch ? '换成 16 位像素' : '换成16位像素', 0, 'retro'], [touch ? '恢复防御设施' : '恢复塔', 2, 'retro'],
        ]) {
          const hint = page.locator('.hints').getByRole('button', { name: text, exact: true });
          if (touch) await press(hint);
          else {
            await page.locator('.box-in textarea').fill(text);
            await press(btn('发送'));
          }
          await press(btn('应用改动'));
          await revision(builds, drawing);
          if (builds === 0 && drawing === 'cel') {
            const go = frame.locator('.modebar .go');
            await press(go);
            await frame.locator('.modebar[data-mode="top"]').waitFor();
            if (!touch) {
              const target = await frame.locator('.modebar .line').evaluate(el => {
                const r = el.getBoundingClientRect();
                return el.ownerDocument.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id;
              });
              assert.equal(target, 'view', 'the camera caption swallowed a post click');
            }
            await press(go);
            await frame.locator('.modebar[data-mode="body"]').waitFor();
          }
          await shot(drawing + '-' + builds);
        }
        await page.goto(start);
        await revision(2, 'retro');
        assert.equal(page.url(), work);
        assert.deepEqual(errors, []);
        continue;
      }
      if (process.argv.includes('--add')) {
        url.searchParams.set('p', touch ? 'grove' : 'oasis');
        const btn = (name) => page.getByRole('button', { name, exact: true });
        await page.goto(url.href);
        await ready(touch ? 'pets' : 'td');
        if (touch) {
          // Earn an actual solo save, then append a defence in the parts panel.
          await press(frame.locator('.touch-btn.talk'));
          await page.waitForFunction(() => JSON.parse(localStorage.getItem('glf-save:grove'))?.meta?.crew?.roster?.length);
          await parts();
          const add = page.getByRole('region', { name: '再加玩法' });
          await press(add.getByRole('button', { name: '加塔防' }));
          await press(add.getByRole('button', { name: '取消添加' }));
          assert.equal(await bar('保存').count(), 0);
          await press(add.getByRole('button', { name: '加塔防' }));
          await press(bar('保存'));
          assert.deepEqual((await ready('pets,td')).slots, []);
          await shot('added');
          await press(sw('塔防'));
          await press(bar('保存'));
          assert.deepEqual((await ready('pets')).slots, ['bank']);
          await page.reload();
          assert.deepEqual((await ready('pets')).slots, ['bank']);
        } else {
          // No credentials. Review the actual maps before committing the edit.
          const say = async () => {
            await page.locator('.box-in textarea').fill('加捉宠');
            await press(btn('发送'));
            await btn('应用改动').waitFor();
          };
          await say();
          await press(btn('保留原版'));
          await ready('td');
          await say();
          await shot('review');
          await press(btn('应用改动'));
          await ready('td,pets');
          await press(frame.getByText('回到主角', { exact: true }).first());
          const game = await (await page.locator('iframe.game').elementHandle()).contentFrame();
          await game.waitForFunction(() => __act.modes.now.id === 'body');
          await page.keyboard.down('w');
          await game.waitForFunction(() => __act.mods.find(m => m.id === 'catch').candidate());
          await page.keyboard.up('w');
          const before = await game.evaluate(() => __act.steps);
          await page.keyboard.press('f');
          await game.waitForFunction(step => __act.steps >= step + 5, before);
          assert.equal(await game.evaluate(() => __act.mods.find(m => m.id === 'pets').readout().roster.length), 0);
          const read = () => game.evaluate(() => {
            const a = __act, f = a.cb.foes.find(f => f.pet);
            return { hp:f.hp, dazed:f.dazed > 0, step:a.steps, distance:Math.hypot(f.ch.feet[0]-a.ch.feet[0], f.ch.feet[2]-a.ch.feet[2]) };
          });
          // Close the gap after knockback. A planted swing cannot chase the animal.
          for (let i = 0; i < 12; i++) {
            const state = await read();
            if (state.dazed && state.distance < 1.9) break;
            const walk = state.distance > 1.65;
            if (walk) await page.keyboard.down('w');
            else await page.keyboard.press('j');
            await game.waitForFunction(step => __act.steps >= step, state.step + (walk ? 4 : 22));
            if (walk) await page.keyboard.up('w');
          }
          assert.ok((await read()).dazed);
          await page.keyboard.press('f');
          await game.waitForFunction(() => __act.mods.find(m => m.id === 'pets').readout().roster.length === 1);
          await shot('added');
          await page.reload();
          await ready('td,pets');
          await page.getByLabel('试哪一夜').selectOption('4');
          await page.waitForFunction(() => {
            const a = document.querySelector('iframe.game')?.contentWindow?.__act;
            return a?.levelName === 'oasis2' && a.mods.some(m => m.id === 'pets');
          });
          await press(btn('撤销这一句'));
          await ready('td');
        }
        assert.deepEqual(errors, []);
        continue;
      }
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
