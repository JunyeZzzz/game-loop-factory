// Against a private, local export only. No debug movement, seeded progress or forced outcomes.
// node scripts/scene-check.mjs http://127.0.0.1:4600/play/ ./shots [motion|companion|defense] [desktop|touch]
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { walkTo } from './walk-to.mjs';
import { rehearsals } from './scene-study.mjs';
import { digest } from './review-receipt.mjs';
import { sceneGaps, sceneReport } from './scene-review.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const [entry, out, only, deviceOnly] = process.argv.slice(2);
const url = new URL(entry);
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
const works = await rehearsals();
const devices = ['desktop', 'touch'];
assert.ok(!only || Object.hasOwn(works, only));
assert.ok(!deviceOnly || devices.includes(deviceOnly));
await fs.mkdir(out);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const result = { scenes: {} };

async function check(scene, device) {
  const touch = device === 'touch', viewport = touch ? { width: 390, height: 844 } : { width: 1120, height: 720 };
  const p = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1,
    reducedMotion: touch ? 'reduce' : 'no-preference' });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !m.location().url.includes('favicon.ico')) errors.push(m.text().slice(0, 160)); });
  if (touch) await p.addInitScript(() => localStorage.setItem('glf-mute', '1'));
  p.setDefaultTimeout(22000);
  const name = scene + '-' + device;
  const shot = tag => p.screenshot({ path: path.join(out, name + '-' + tag + '.jpg'), quality: 89 });
  const click = el => touch ? el.tap() : el.click();
  const act = (key, button) => touch ? click(p.locator('.touch-btn.' + button)) : p.keyboard.press(key);
  // Four simulation seconds can take much longer on software WebGL. The
  // wall-clock guard does not change the actual capture window.
  const cue = key => p.waitForFunction(k => __act.cues.events.some(e => e.key === k), key,
    { timeout: key === 'escape' ? 90000 : 30000 });
  const menu = p.locator('.hud.choice');
  const choose = async text => {
    await click(menu.locator('button b').filter({ hasText: text }).first());
    await menu.waitFor({ state: 'hidden' });
  };
  const runtime = (await (await p.request.get(new URL('build.json', url).href)).json()).runtime;
  const work = digest(works[scene]);
  assert.equal(digest(await (await p.request.get(new URL('levels/' + scene + '.json', url).href)).json()), work);
  if (result.runtime) assert.equal(result.runtime, runtime);
  result.runtime = runtime;
  const spec = { scene, work, runtime };
  let next, outcome, observations;
  try {
    const start = new URL(url);
    start.searchParams.set('level', scene);
    start.searchParams.set('trace', 'cues');
    if (touch) start.searchParams.set('detail', 'low');
    await p.goto(start.href);
    await p.waitForFunction(() => window.__act?.steps > 5 && !document.querySelector('#curtain.on') &&
      __act.view.presentation.pack === 'ready' && __act.cues);
    assert.equal(await p.evaluate(() => __act.build.runtime), runtime);
    if (start.searchParams.has('art')) {
      spec.edition = await p.evaluate(() => __act.view.presentation.id);
      assert.equal(spec.edition, start.searchParams.get('art'));
    }
    if (start.searchParams.has('drawing')) {
      const drawing = start.searchParams.get('drawing');
      await p.waitForFunction(id => __act.view.drawing.active === id && __act.view.drawing.calls > 0, drawing);
      spec.drawing = await p.evaluate(() => __act.view.drawing);
      assert.equal(spec.drawing.state, 'ready');
    }
    await shot('start');
    if (scene === 'motion') {
      // A continuous change of heading. Two separate taps can walk and stop twice.
      const cdp = touch && await p.context().newCDPSession(p);
      const stick = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{ id: 1, x, y }],
      });
      if (touch) { await stick('touchStart', 68, 550); await stick('touchMove', 68, 493); }
      else await p.keyboard.down('w');
      await cue('run');
      if (touch) await stick('touchMove', 124, 550);
      else { await p.keyboard.down('d'); await p.keyboard.up('w'); }
      await cue('turn');
      if (touch) await stick('touchEnd');
      else await p.keyboard.up('d');
      await act('Space', 'jump');
      await cue('jump'); await shot('jump'); await cue('land');
      const hp = () => p.evaluate(() => __act.cb.foes.find(f => f.id === 'spar').hp);
      const before = await hp();
      await act('j', 'attack'); await cue('swing');
      await p.waitForFunction(() => !__act.cb.hero.act);
      assert.equal(await hp(), before);
      assert.equal(await p.evaluate(() => __act.cues.events.some(e => e.key === 'impact')), false);
      await walkTo(p, touch, -14, -1.1);
      await act('q', 'lock');
      await p.waitForFunction(() => __act.cb.lock?.id === 'spar');
      for (let i = 0; i < 7 && await hp() >= before; ++i) {
        await act('j', 'attack');
        const n = await p.evaluate(() => __act.steps);
        await p.waitForFunction(n => __act.steps > n + 12, n);
      }
      await cue('impact'); await shot('hit');
      assert.ok(await hp() < before);
      const pos = await p.evaluate(() => __act.ch.feet);
      await walkTo(p, touch, -14, -4);
      const moved = await p.evaluate(at => Math.hypot(__act.ch.feet[0] - at[0], __act.ch.feet[2] - at[2]), pos);
      assert.ok(moved > 0.7);
      observations = { before, after: await hp(), moved, missed: true };
      next = '收招后走开';
    } else if (scene === 'companion') {
      assert.equal(await p.locator('.notice:visible').filter({ hasText: '找栖息地' }).count(), 0);
      await walkTo(p, touch, 0, -6);
      const wild = () => p.evaluate(() => {
        const f = __act.cb.foes.find(x => x.id === 'bank');
        return { dazed: f.dazed > 0, at: f.ch.feet, near: __act.mods.find(m => m.id === 'catch').candidate() === f.id };
      });
      const fight = async () => {
        if (await p.evaluate(() => !__act.cb.lock)) await act('q', 'lock');
        for (let i = 0; i < 12 && !(await wild()).dazed; ++i) {
          const n = await p.evaluate(() => __act.steps);
          await act('j', 'attack');
          await p.waitForFunction(n => __act.steps > n + 21, n);
        }
        assert.ok((await wild()).dazed);
      };
      await act('f', 'talk');
      assert.equal(await p.evaluate(() => __act.world.state.crew.roster.length), 0);
      await fight(); await shot('daze'); await cue('escape');
      if (await p.evaluate(() => !__act.cb.lock)) await walkTo(p, touch, 0, -7);
      await fight();
      const f = await wild();
      if (!f.near) await walkTo(p, touch, f.at[0], f.at[2], 'bank');
      await act('f', 'talk');
      await menu.locator('.title').filter({ hasText: '新伙伴' }).waitFor();
      await shot('join');
      const point = await p.evaluate(() => {
        const a = __act.mods.find(m => m.id === 'pets').arrival;
        const [x, y, z] = a.ch.feet;
        return __act.view.project([x, y + a.ch.T.height * 0.6, z]);
      });
      const box = await menu.boundingBox();
      assert.ok(point && point[0] > 0 && point[0] < viewport.width && point[1] > 0 && point[1] < viewport.height &&
        (point[0] < box.x || point[1] < box.y));
      for (const label of ['跟随出战', '留在原地', '培养', '学会']) assert.ok((await menu.innerText()).includes(label));
      await choose('留在原地');
      await cue('wait');
      const ally = () => p.evaluate(() => __act.mods.find(m => m.id === 'pets').readout().roster[0]);
      const left = (await ally()).at;
      await walkTo(p, touch, 0, -11.2);
      const stayed = await ally();
      assert.ok(stayed.waiting);
      assert.ok(Math.hypot(stayed.at[0] - left[0], stayed.at[2] - left[2]) < 0.05);
      const dist = pos => p.evaluate(at => Math.hypot(__act.ch.feet[0] - at[0], __act.ch.feet[2] - at[2]), pos);
      const apart = await dist(stayed.at);
      assert.ok(apart > 3);
      await shot('wait');
      await click(p.locator('.modebar button').filter({ hasText: '伙伴' }));
      await click(menu.locator('button b').filter({ hasText: '铃雪团' }).first());
      const model = menu.locator('canvas.subject');
      await model.waitFor();
      const pixels = () => model.evaluate(c => {
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let count = 0, sum = 0;
        for (let i = 0; i < d.length; i += 28) { if (d[i + 3]) count++; sum += d[i] * (i % 19); }
        return { count, sum };
      });
      const front = await pixels();
      assert.ok(front.count > 250);
      await shot('book');
      await click(menu.locator('[data-spin]').last());
      await p.evaluate(() => new Promise(requestAnimationFrame));
      const side = await pixels();
      assert.notEqual(front.sum, side.sum);
      await click(model);
      assert.deepEqual((await ally()).at, stayed.at);
      const gold = await p.evaluate(() => __act.world.state.wallet.gold);
      await click(menu.locator('button.train'));
      await menu.locator('output').filter({ hasText: '生命上限' }).waitFor();
      const trained = await ally();
      assert.ok(trained.lv > stayed.lv && trained.hpMax > stayed.hpMax && trained.waiting);
      const paid = gold - await p.evaluate(() => __act.world.state.wallet.gold);
      assert.equal(paid, works[scene].pets.cost);
      if (spec.drawing) {
        const canvas = menu.locator('.landscape');
        if (await canvas.count()) {
          const image=await canvas.evaluate(c=>c.toDataURL());
          const overflow=await menu.evaluate(el=>el.scrollWidth-el.clientWidth);
          spec.plate={image:digest(image),overflow};
          assert.ok(overflow<=1,'图鉴横向超出屏幕');
        }
      }
      await shot('trained');
      if (spec.plate && start.searchParams.has('wardrobe')) {
        const zoom=menu.locator('[data-zoom]');
        await click(zoom);
        assert.equal(await zoom.getAttribute('aria-pressed'),'true');
        await click(zoom);
        const other=spec.drawing.id==='ink'?'retro':'ink';
        const swaps=[];
        for (const id of [other,spec.drawing.id]){
          await p.evaluate(id=>{
            const control=document.querySelector('.artbar select');
            control.value=id;control.dispatchEvent(new Event('change'));
          },id);
          await p.waitForFunction(id=>__act.view.drawing.active===id && document.body.dataset.drawn===id,id);
          await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
          const nextPlate=digest(await menu.locator('.landscape').evaluate(c=>c.toDataURL()));
          assert.equal(nextPlate===spec.plate.image,id===spec.drawing.id);
          assert.deepEqual(await ally(),trained);
          assert.equal(gold-paid,await p.evaluate(()=>__act.world.state.wallet.gold));
          swaps.push({id,image:nextPlate});
        }
        spec.plate.swaps=swaps;
      }
      const changes = [];
      if (['coast','lunar'].includes(spec.edition)) {
        const zoom = menu.locator('[data-zoom]');
        await click(zoom);
        assert.equal(await zoom.getAttribute('aria-pressed'), 'true');
        assert.ok(await model.evaluate(c => c.classList.contains('closeup')));
        await shot('zoom');
        await click(zoom);
        for (const id of [spec.edition === 'lunar' ? 'coast' : 'lunar', spec.edition]) {
          await p.evaluate(id => document.querySelector('[data-look="' + id + '"]').click(), id);
          await p.waitForFunction(id => __act.view.presentation.id === id && __act.view.presentation.pack === 'ready'
            && document.body.dataset.petLook === id, id);
          await p.evaluate(() => new Promise(requestAnimationFrame));
          const image = await pixels();
          assert.ok(image.count > 250);
          assert.deepEqual(await ally(), trained);
          changes.push({ id, image });
        }
        assert.notEqual(changes[0].image.sum, changes[1].image.sum);
      }
      await choose('召回跟随');
      await cue('recall');
      await p.waitForFunction(pos => {
        const a = __act.mods.find(m => m.id === 'pets').readout().roster[0];
        return !a.waiting && Math.hypot(a.at[0] - pos[0], a.at[2] - pos[2]) > 0.35;
      }, left);
      const recalled = await dist((await ally()).at);
      assert.ok(recalled < apart);
      observations = { point, viewport, menu: [box.x, box.y], left, stayed: stayed.at, apart, recalled,
        gallery: { front, side, paid, ...(changes.length ? { changes } : {}), before: stayed.lv, after: trained.lv } };
      next = '等候后离开，召回伙伴向玩家移动';
    } else {
      for (const id of ['yard-ne', 'yard-nw']) {
        const xy = await p.evaluate(id => __act.view.project(__act.mods.find(m => m.id === 'line').targets().find(t => t.id === id).at), id);
        if (touch) await p.touchscreen.tap(...xy);
        else await p.mouse.click(...xy);
        await choose('弩台');
      }
      await cue('build'); await shot('tower');
      await click(p.locator('.modebar button').filter({ hasText: '开战' }));
      await cue('strike'); await shot('fire');
      await p.waitForFunction(() => __act.cues.events.some(e => e.key === 'hold'), null, { timeout: 105000 });
      await shot('hold');
      const state = await p.evaluate(() => {
        const mod = id => __act.mods.find(m => m.id === id);
        const { wave, of, held } = mod('waves').readout(), { guard, lost } = mod('line').readout();
        return { wave, of, held, lost, hp: guard.hp };
      });
      assert.ok(state.held && state.of === 2 && state.wave === state.of && state.hp > 0 && !state.lost);
      await p.locator('.hud.panel:not(.chat)').filter({ hasText: '接着打' }).waitFor();
      await shot('end'); observations = state;
      outcome = 'held'; next = '显示结算和接着打';
    }
    const run = { ...spec, device, ...await p.evaluate(() => __act.cues), observations, outcome, next };
    console.log(name, run.events.map(e => e.key).join(' '), run.rendered.length);
    assert.deepEqual(errors, []);
    const gaps = sceneGaps(spec, run);
    if (gaps.length) await fs.writeFile(path.join(out, name+'-incomplete.json'), JSON.stringify(run,null,2));
    assert.deepEqual(gaps, []);
    (result.scenes[scene] ??= { work })[device] = run;
  } catch (err) {
    await shot('error');
    console.log(name, errors.slice(0, 3), await p.evaluate(() => window.__act && [__act.steps, __act.ch.feet,
      __act.cues?.events.slice(-22).map(e => e.key), document.body.innerText.slice(0, 230)]));
    throw err;
  } finally { await p.close(); }
}

try {
  for (const scene of only ? [only] : Object.keys(works))
    for (const device of deviceOnly ? [deviceOnly] : devices) {
      await check(scene, device);
      await fs.writeFile(path.join(out, 'scenes.json'), JSON.stringify(result, null, 2) + '\n');
    }
  const file = path.join(out, 'scenes.json');
  if (!only && !deviceOnly) assert.deepEqual(sceneReport(file, undefined, { craft: true }), []);
} finally { await browser.close(); }
