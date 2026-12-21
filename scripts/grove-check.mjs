// SB.6c. Import the saved field work into a fresh local browser. After loading,
// only player controls change the game. No travel, console commands or seeded progress.
// node scripts/grove-check.mjs http://127.0.0.1:4600/act/ [shots] [desktop|touch] [--orders|--retry]
// --published tests the actual independent companion link from scene-study,
// including its drawing, normal saves and a page reload. No local import.
// SU.37: append ?art=meadow or ?art=snow to the URL with --retry for a separate comparison.
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { parseWork, createWork, workFile } from '../platform/src/works.js';
import { apply } from '../src/act/remake.js';
import { walkTo } from './walk-to.mjs';
import { digest } from './review-receipt.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const url = new URL(process.argv[2] || 'http://127.0.0.1:4600/act/');
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname), '请用本地游戏页面');
const published = process.argv.includes('--published');
const retry = published || process.argv.includes('--retry');
const style = url.searchParams.get('art');
const orders = retry || process.argv.includes('--orders');
const deviceArg = process.argv.slice(4).find((arg) => !arg.startsWith('--'));
if (deviceArg) assert.ok(['desktop', 'touch'].includes(deviceArg));
const out = process.argv[3];
if (out) await fs.mkdir(out, { recursive: true });
const source = retry ? 'retry/again' : 'grove-field';
const file = parseWork(await fs.readFile(new URL('../docs/data/acceptance/' + source + '.glf.json', import.meta.url), 'utf8'));
assert.ifError(file.why);
let build;
if (published) {
  assert.ok(!style && url.searchParams.get('level') === 'companion' && url.searchParams.has('as'));
  const { rehearsals } = await import('./scene-study.mjs');
  const { companion } = await rehearsals();
  const { presentation, ...base } = companion;
  assert.deepEqual(base, file.game.camp, 'appearance must leave the selected game intact');
  assert.deepEqual(await (await fetch(new URL('levels/companion.json', url))).json(), companion);
  build = await (await fetch(new URL('build.json', url))).json();
  file.game.camp = companion;
  const exported = workFile(file, file.game, build.commit);
  assert.ifError(exported.why);
  if (out) await fs.writeFile(path.join(out, 'companion.glf.json'), exported.body + '\n');
}
if (style) {
  assert.ok(retry && ['meadow', 'snow', 'valley'].includes(style));
  file.game.camp.presentation = JSON.parse(await fs.readFile(new URL('../docs/data/art/shore.json', import.meta.url), 'utf8'));
  if (style === 'valley') file.game.camp.presentation.style = style;
}
if (orders && !retry) {
  const next = apply(file.base, file.game, [{ op: 'set', of: 'pets', id: file.base, k: 'orders', v: 'field' }]);
  assert.ifError(next.why);
  file.game = next.game;
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const device of ['desktop', 'touch']) {
    if (deviceArg && device !== deviceArg) continue;
    const touch = device === 'touch', viewport = touch ? { width: 390, height: 844 } : { width: 1120, height: 720 };
    const p = await browser.newPage({ viewport, isMobile: touch, hasTouch: touch });
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.setDefaultTimeout(published ? 45000 : 18000);
    const trace = { device, work: file.name, fingerprint: digest(file.game) };
    const book = p.locator('.hud.choice');
    const tap = el => touch ? el.tap() : el.click();
    const interact = () => touch ? tap(p.locator('.touch-btn.talk')) : p.keyboard.press('f');
    const ready = async () => {
      await p.waitForFunction(() => window.__act?.steps > 5 && !document.querySelector('#curtain.on'));
      if (published) {
        await p.waitForFunction(d => __act.view.presentation.pack === 'ready' && __act.view.drawing.active === d,
          url.searchParams.get('drawing') || 'original');
        const pageBuild = await p.evaluate(() => __act.build);
        assert.equal(pageBuild.runtime, build.runtime);
        trace.bundle = build.runtime;
        trace.drawing = await p.evaluate(() => __act.view.drawing.active);
      }
      if (style === 'valley') await p.waitForFunction(() => window.__act.view.presentation.pack === 'ready');
    };
    const cue = async (id, state, label) => {
      if (!style) return;
      await p.waitForFunction(([id, state]) => window.__act.view.presentation.actors
        .some((a) => a.id === id && a.state === state && a.label), [id, state]);
      const frame = await p.evaluate(id => {
        const { view } = window.__act;
        return { style: view.presentation.id, ...view.presentation.actors.find((a) => a.id === id) };
      }, id);
      assert.match(frame.label, label);
      (trace.appearance ??= []).push(frame);
    };
    const change = async (name) => {
      const control = (id) => p.locator('.artbar [data-look="' + id + '"]');
      if (await control('open').isVisible()) await tap(control('open'));
      await tap(control(name));
    };
    const snap = async tag => {
      if (out) await p.screenshot({ path: path.join(out, device + '-' + tag + '.jpg'), quality: 88 });
    };
    const choose = name => tap(book.locator('button b').filter({ hasText: name }).first());
    const detail = async () => {
      await tap(p.locator('.modebar button').filter({ hasText: '伙伴' }));
      await book.getByText(/伙伴图鉴/).waitFor();
      await choose('铃雪团');
      if (await book.evaluate(el => el.classList.contains('collection'))) {
        const details = book.locator('.details');
        await details.locator('.title').filter({ hasText: '铃雪团' }).waitFor();
        assert.ok(await details.locator('section.health').isVisible());
        assert.ok(await book.locator('canvas.subject').isVisible());
        return details.getAttribute('aria-label');
      }
      return book.locator('.about').innerText();
    };
    const state = () => p.evaluate(() => {
      const { ch, world, cb, mods } = window.__act;
      const pets = mods.find((m) => m.id === 'pets');
      const r = pets.readout();
      return { pos: ch.feet.map((n) => +n.toFixed(2)), gold: world.state.wallet.gold, seen: r.seen,
        guide: pets.guide(), team: r.roster.map(({ id, lv, skill, hpMax, dmg, training }) => ({ id, lv, skill, hpMax, dmg, training })),
        equip: world.state.equip, tea: world.bag.count('tea'), run: ch.T.run, stamina: cb.hero.staminaMax,
        opened: mods.find((m) => m.id === 'things').readout().opened };
    });

    try {
      const play = new URL(url);
      if (!published) {
        const data = new Map();
        const store = {
          getItem: (k) => data.get(k) || null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k),
        };
        const work = createWork(store, file.base, file.name, file.game, { imported: true });
        assert.ifError(work.why);
        await p.goto(new URL('build.json', url).href);
        await p.evaluate(entries => entries.forEach(([k, v]) => localStorage.setItem(k, v)), [...data]);
        play.searchParams.set('level', file.base);
        if (style) play.searchParams.set('compare', 'legacy');
        play.searchParams.set('as', work.work.id);
      }
      await p.goto(play.href);
      await ready();
      assert.equal((await state()).team.length, 0);
      await snap('start');
      if (retry) {
        if (style) {
          await cue('bank', 'awake', /清醒/);
          const before = await state();
          await change('pin');
          await change(style === 'snow' ? 'meadow' : 'snow');
          assert.equal(await p.evaluate(() => window.__act.view.presentation.pin), style);
          await change('plain');
          assert.equal(await p.evaluate(() => window.__act.view.presentation.id), 'plain');
          await change(style);
          await cue('bank', 'awake', /清醒/);
          assert.deepEqual(await state(), before);
        }
        const wild = () => p.evaluate(() => {
          const { cb, ch, mods } = window.__act;
          const f = cb.foes.find((x) => x.id === 'bank');
          return { hp: f.hp, dazed: f.dazed > 0, target: mods.find((m) => m.id === 'catch').candidate(),
            distance: Math.hypot(f.ch.feet[0] - ch.feet[0], f.ch.feet[2] - ch.feet[2]) };
        });
        const fight = async () => {
          const hits = [];
          for (let i = 0; i < 12; i++) {
            const before = await wild();
            if (before.dazed) break;
            const step = await p.evaluate(() => window.__act.steps);
            if (touch) await tap(p.locator('.touch-btn.attack'));
            else await p.keyboard.press('j');
            await p.waitForFunction((n) => window.__act.steps >= n + 21, step);
            const after = await wild();
            if (after.hp < before.hp) hits.push(after.hp);
          }
          assert.ok((await wild()).dazed, '未打晕第一只');
          return hits;
        };
        trace.spawn = await wild();
        assert.equal(trace.spawn.target, undefined);
        if (touch) assert.ok(await p.locator('.touch-btn.talk').isHidden());
        else await interact();
        await walkTo(p, touch, 0, -6);
        await p.waitForFunction(() => window.__act.mods.find((m) => m.id === 'catch').candidate() === 'bank');
        await interact();
        assert.equal((await state()).team.length, 0);
        trace.firstHits = await fight();
        await cue('bank', 'dazed', /(可捉|靠近再捉) [1-4]秒/);
        await snap('miss');
        await p.waitForFunction(() => !(window.__act.cb.foes.find((f) => f.id === 'bank').dazed > 0), null, { timeout: 60000 });
        trace.woke = await wild();
        if (style) await p.waitForFunction(() => window.__act.view.presentation.actors
          .some((a) => a.id === 'bank' && ['awake', 'alert'].includes(a.state)));
        assert.equal(trace.woke.hp, trace.spawn.hp);
        assert.equal((await state()).team.length, 0);
        trace.secondHits = await fight();
        // A hit can land beyond interaction reach. Walk up during this same window, never teleport.
        if ((await wild()).target !== 'bank') {
          trace.approach = await wild();
          const [x, , z] = await p.evaluate(() => window.__act.cb.foes.find(f => f.id === 'bank').ch.feet);
          await walkTo(p, touch, x, z, 'bank');
          assert.ok((await wild()).dazed);
        }
        assert.equal((await wild()).target, 'bank');
      }
      await interact();
      await book.getByText(/新伙伴/).waitFor();
      trace.first = await state();
      assert.deepEqual(trace.first.seen, ['bell']);
      assert.equal(trace.first.guide.why, 'habitat');
      assert.equal(trace.first.guide.at, undefined);
      assert.equal(trace.first.gold, 45);
      assert.match(await book.innerText(), /生命上限 22 → 26.*伤害 2 → 2\.4/);
      await snap('welcome');
      await choose('跟随出战');
      await book.waitFor({ state: 'hidden' });
      if (orders) {
        if (retry) await walkTo(p, touch, 0, -11.2);
        await p.waitForFunction(() => window.__act.mods.find((m) => m.id === 'pets').spot()?.name === '铃雪团');
        trace.orderDistance = await p.evaluate(() => {
          const { ch, mods } = window.__act;
          const { at } = mods.find((m) => m.id === 'pets').readout().roster[0];
          return Math.hypot(ch.feet[0] - at[0], ch.feet[2] - at[2]);
        });
        await snap('near');
        await interact();
        await book.locator('.title').filter({ hasText: '铃雪团' }).waitFor();
        await choose('留在原地');
        await book.waitFor({ state: 'hidden' });
        trace.left = await p.evaluate(() => window.__act.mods.find((m) => m.id === 'pets').readout().roster[0].at);
        if (style) {
          await cue('ally:bank', 'wait', /等候/);
          await change(style === 'snow' ? 'meadow' : 'snow');
          await cue('ally:bank', 'wait', /等候/);
          await snap('wait');
          if (style === 'valley') {
            await change(style);
            await cue('ally:bank', 'wait', /等候/);
            await snap('kit-wait');
          }
        }
      }
      trace.before = await detail();
      if (orders) assert.match(trace.before, /原地等候/);
      assert.match(trace.before, /生命 22\/22.*经验 0\/4/);
      assert.match(trace.before, /当前伤害 2 .*1\.1 秒一次/);
      await snap('profile');
      await choose('培养一级');
      await p.waitForFunction(() => window.__act.world.state.crew.roster[0].training === 1);
      if (await book.isVisible()) {
        await book.locator('output').filter({ hasText: '生命上限' }).waitFor();
        await tap(book.locator('button.skip'));
        await book.waitFor({ state: 'hidden' });
      }
      trace.after = await detail();
      assert.match(trace.after, /生命 26\/26/);
      assert.match(trace.after, /当前伤害 2\.4/);
      await tap(book.locator('button.skip'));
      await book.waitFor({ state: 'hidden' });

      await walkTo(p, touch, -2.25, -5.45);
      await p.waitForFunction(() => window.__act.mods.find((m) => m.id === 'things').readout().near?.id === 'trail-kit');
      if (orders) {
        const pet = await p.evaluate(() => window.__act.mods.find((m) => m.id === 'pets').readout().roster[0]);
        assert.ok(pet.waiting && !pet.post);
        const pos = (await state()).pos;
        trace.drift = Math.hypot(pet.at[0] - trace.left[0], pet.at[2] - trace.left[2]);
        trace.separation = Math.hypot(pet.at[0] - pos[0], pet.at[2] - pos[2]);
        assert.ok(trace.drift < 1 && trace.separation > 3);
      }
      await snap('kit');
      await interact();
      await p.waitForFunction(() => window.__act.world.bag.count('tea') && window.__act.world.bag.count('bell-charm'));
      if (touch) {
        await p.setViewportSize({ width: 844, height: 390 });
        await tap(p.locator('.touch-btn.bag'));
      } else await p.keyboard.press('b');
      await p.locator('.panel.loadout').waitFor();
      // A second tap on an already focused item would equip it immediately.
      const charm = p.locator('.panel .grid .cell').filter({ hasText: '踏风铃' });
      if (!await charm.evaluate(el => el.classList.contains('on'))) await tap(charm);
      await tap(p.locator('.panel .acts button').filter({ hasText: '穿上' }));
      await p.waitForFunction(() => window.__act.world.state.equip.charm === 'bell-charm');
      await snap('bag');
      await tap(p.locator('.panel .x'));
      trace.worn = await state();
      assert.equal(trace.worn.run, trace.first.run + 1);
      assert.equal(trace.worn.stamina, trace.first.stamina + 12);
      assert.equal(trace.worn.gold, 20);
      assert.equal(trace.worn.tea, 1);
      assert.deepEqual(trace.worn.opened, ['trail-kit']);
      assert.equal(trace.worn.team[0].training, 1);

      if (orders) {
        assert.equal(await detail(), trace.after);
        await choose('召回跟随');
        await book.waitFor({ state: 'hidden' });
        await cue('ally:bank', 'follow', /跟随/);
        trace.recalled = await detail();
        assert.match(trace.recalled, /跟随.*生命 26\/26/);
        await tap(book.locator('button.skip'));
      }
      await p.reload();
      await ready();
      trace.reopened = await state();
      for (const k of ['team', 'seen', 'equip', 'gold', 'run', 'stamina', 'tea', 'opened'])
        assert.deepEqual(trace.reopened[k], trace.worn[k], k);
      assert.equal(await detail(), trace.recalled ?? trace.after);
      await snap('reopen');
      assert.deepEqual(errors, []);
      if (out) await fs.writeFile(path.join(out, device + '.json'), JSON.stringify(trace, null, 2) + '\n');
      console.log(device, '收服、查看、培养、开箱、穿戴、重开通过', trace.worn.pos, trace.after);
    } catch (e) {
      await snap('error').catch(() => {});
      console.error(device, errors, await state().catch(() => null));
      throw e;
    } finally { await p.close(); }
  }
} finally { await browser.close(); }
