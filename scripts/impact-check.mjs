// SU.50. Compare real input, simulation events and onAfterRender delivery.
// CHROMIUM_PATH=... node scripts/impact-check.mjs http://localhost:3000/impact/play/ out [case]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { walkTo } from './walk-to.mjs';
import { digest } from './review-receipt.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const [entry, out, only] = process.argv.slice(2);
const url = new URL(entry);
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
const cases = {
  plain: { level: 'footing' },
  off: { level: 'footing', cues: 'off' },
  reduced: { level: 'footing', detail: 'low' },
  ink: { level: 'footing', drawing: 'ink' },
  companion: { level: 'companion', drawing: 'cel' },
  oasis: { level: 'oasis' },
  snowpost: { level: 'snowpost' },
};
if (only) assert.ok(Object.hasOwn(cases, only));
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const [id, params] of Object.entries(cases)) {
    if (only && only !== id) continue;
    const { level } = params;
    const spec = await (await fetch(new URL('levels/' + level + '.json', url))).json();
    const touch = id === 'reduced';
    const p = await browser.newPage({ viewport: touch ? { width: 390, height: 844 } : { width: 864, height: 540 },
      isMobile: touch, hasTouch: touch });
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    const press = (key, button) => touch ? p.locator('.touch-btn.' + button).tap() : p.keyboard.press(key);
    const attack = () => press('j', 'attack');
    const steps = async n => p.waitForFunction(end => __act.steps >= end, await p.evaluate(() => __act.steps) + n);
    const play = new URL(url);
    play.search = new URLSearchParams({ ...params, trace: 'cues', as: 'strike-' + id });
    try {
      await p.goto(play.href);
      await p.waitForFunction(d => window.__act?.steps > 5 && !document.querySelector('#curtain.on') &&
        (!d || __act.view.drawing.active === d), params.drawing || null);
      const probe = await p.evaluateHandle(() => {
        const { cb } = __act, original = cb.step, facts = [];
        cb.step = function (...args) {
          const result = original.apply(this, args);
          for (const e of cb.events) if (e.by === 'hero' && ['swing', 'hit'].includes(e.type))
            facts.push({ type: e.type, target: e.to, damage: e.dmg, freeze: cb.hero.freeze });
          return result;
        };
        return facts;
      });
      if (spec.line) {
        const point = await p.evaluate(() => {
          const { mods, view } = __act;
          const tower = mods.flatMap(m => m.targets?.() || []).find(t => t.id === 'grow');
          return view.project(tower.at);
        });
        await p.mouse.click(...point);
        await p.locator('.hud.choice button').filter({ hasText: '提前叫下一波' }).click();
        await p.waitForFunction(() => __act.modes.now.id === 'body');
      }
      await attack(); await steps(32);
      await p.waitForFunction(() => !__act.cb.hero.act);
      const miss = await probe.jsonValue();
      assert.ok(miss.some(e => e.type === 'swing') && !miss.some(e => e.type === 'hit'));
      assert.ok(!await p.evaluate(() => __act.cues?.rendered.some(e => e.fx === 'sparks')));
      if (level === 'footing') {
        await walkTo(p, touch, -4, -4.65);
        await press('q', 'lock');
      } else if (level === 'companion') await walkTo(p, touch, 0, -6);
      else await meetWave(p, level);
      for (let i = 0; i < 7; i++) {
        await attack(); await steps(18);
        if ((await probe.jsonValue()).some(e => e.type === 'hit')) break;
      }
      const facts = await probe.jsonValue();
      const trace = await p.evaluate(() => ({ runtime: __act.build.runtime, reduced: __act.cues?.reduced,
        events: __act.cues?.events.filter(e => ['swing', 'impact'].includes(e.key)) || [],
        rendered: __act.cues?.rendered.filter(e => ['arc', 'sparks'].includes(e.fx)) || [] }));
      const row = { id, params, device: touch ? 'touch' : 'desktop', level: digest(spec), facts, ...trace };
      console.log(id, JSON.stringify({ facts, rendered: trace.rendered }));
      const hits = facts.filter(e => e.type === 'hit' && e.damage > 0);
      assert.ok(hits.length && hits[0].freeze > 0);
      assert.deepEqual(errors, []);
      if (params.cues === 'off') assert.equal(trace.rendered.length, 0);
      else {
        assert.equal(trace.reduced, touch);
        const sparks = trace.rendered.filter(e => e.fx === 'sparks');
        assert.equal(sparks.length, hits.length);
        for (const h of hits) {
          const { contact, body } = sparks.find(e => e.target === h.target);
          const [x,y,z] = body.feet;
          assert.ok(Math.abs(Math.hypot(contact[0] - x, contact[2] - z) - body.radius) < 1e-5);
          assert.ok(contact[1] >= y && contact[1] <= y + body.height);
          if (level === 'snowpost') assert.ok(body.radius > 1, '火花要在长大后的雪滚子表面');
        }
        const arcs = trace.rendered.filter(e => e.fx === 'arc');
        if (spec.parts?.view === 'first') assert.equal(arcs.length, 0);
        else assert.ok(arcs.some(e => e.bladeSamples >= 2));
      }
      await fs.writeFile(path.join(out, id + '.json'), JSON.stringify(row, null, 2) + '\n');
    } catch (e) {
      console.error(id, errors, await p.evaluate(() => [__act.ch.feet, __act.modes.now.id, __act.cb.lock?.id]).catch(() => null));
      await p.screenshot({ path: path.join(out, id + '-error.jpg') }).catch(() => {});
      throw e;
    } finally { await p.close(); }
  }
} finally { await browser.close(); }

// Meet an actual first-wave enemy on its path. No seed, teleport or simulated hit.
async function meetWave(p, level) {
  const [x, z] = level === 'oasis' ? [-5.5, -15] : [-0.8, -12];
  await walkTo(p, false, x, z);
  // The rolling foe bursts on entering 3.18 m. Start the thrust before it
  // gets there, leaving time for the weapon's wind-up and one rendered frame.
  await p.waitForFunction(distance => {
    const { cb, ch } = __act;
    return cb.foes.some(f => f.hp > 0 && !f.dormant &&
      Math.hypot(f.ch.feet[0] - ch.feet[0], f.ch.feet[2] - ch.feet[2]) <= distance);
  }, level === 'snowpost' ? 4.78 : 3.1, { timeout: 110000 });
  if (level === 'oasis') await p.keyboard.press('q');
}
