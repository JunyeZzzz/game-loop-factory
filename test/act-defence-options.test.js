import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { partsOf, playSaveSlot, playSwitches, withParts } from '../src/act/parts.js';
import { apply, checkBuild, firstPrompt, hintsOf, keepChanges } from '../src/act/remake.js';
import { readEdits, undoLast } from '../src/act/edit.js';
import { fieldVisit, meet } from '../src/act/first-journey.js';
import { proveNights } from '../src/act/hold.js';
import { reviewExperience } from '../src/act/experience.js';
import { shortcutOf } from '../platform/src/shortcuts.js';
import { defenceDrafts } from '../scripts/defence-drafts.mjs';

await R.init();
const [solo, built, watch, pixel, restored] = (await defenceDrafts()).map(d => d.game);
const on = { op: 'part', id: 'defences', v: true }, off = { ...on, v: false };
const load = name => JSON.parse(fs.readFileSync(new URL('../src/act/levels/' + name + '.json', import.meta.url)));
const slot = g => playSaveSlot('work', g.camp);
const change = (g, ...ops) => {
  const r = apply(g.camp.name, g, ops);
  assert.ifError(r.why);
  assert.deepEqual(checkBuild(g.camp.name, r.game), []);
  return r.game;
};

test('one work, five revisions. Only construction and its upgrades leave, independent of drawing and play order', () => {
  const raw = watch.camp, s = withParts(raw);
  assert.deepEqual(s.line.builds, []);
  assert.equal(raw.line.builds.length, 2);
  assert.deepEqual(s.grow.tree.map(x => x.id), ['heart']);
  assert.ok(!s.progression.includes('upgrades') && s.progression.includes('hero'));
  for (const k of ['waves','harder','pets','pieces','spawn','start','items']) assert.deepEqual(s[k], built.camp[k], k);
  assert.deepEqual(s.line.guard, built.camp.line.guard);
  assert.deepEqual(s.line.lanes, built.camp.line.lanes);
  assert.deepEqual(s.grow.hero, built.camp.grow.hero);
  assert.deepEqual(change(watch, on), built);
  assert.deepEqual(change(built, { op:'part', id:'artStyle', v:'retro' }), restored);
  assert.deepEqual(change(pixel, on), restored);
  assert.equal(slot(pixel), slot(watch));
  assert.equal(slot(restored), slot(built));
  assert.equal(new Set([solo,built,watch].map(slot)).size, 3);
  const td = playSwitches(raw).find(p => p.id === 'td');
  const flip = v => td.parts.map(id => ({ op:'part', id, v }));
  const pets = change(pixel, ...flip(false));
  assert.equal(slot(pets), slot(solo));
  assert.ok(!withParts(pets.camp).line);
  assert.equal(partsOf('grove',pets).find(p => p.id === 'defences').state,'none');
  assert.deepEqual(change(pets, ...flip(true)), pixel);
});

test('exact shortcuts, part edits, undo and replay keep the author’s own settings', () => {
  const project = g => ({ parts: partsOf('grove', g) });
  assert.equal(shortcutOf(project(solo), '去掉塔'), null);
  assert.match(apply('grove', solo, [off]).why, /没有可切换的防御设施/);
  assert.ok(hintsOf(built.camp).includes('去掉防御设施'));
  assert.ok(hintsOf(watch.camp).includes('换成 16 位像素'));
  assert.ok(hintsOf(pixel.camp).includes('恢复防御设施'));
  assert.deepEqual(shortcutOf(project(watch), '换成 16 位像素'), {op:'part', id:'artStyle', v:'retro'});
  assert.deepEqual(shortcutOf(project(built), '去掉塔'), off);
  assert.deepEqual(shortcutOf(project(pixel), '恢复塔'), on);
  for (const text of ['去掉塔防','去掉塔，换个地图','恢复塔但保留现在的画风','换成16位像素，换个主角'])
    assert.equal(shortcutOf(project(built), text), null);
  assert.match(firstPrompt('grove', built, '只撤掉建造'), /"id":"defences","v":false/);
  const data = new Map(), store = { getItem:k => data.get(k) ?? null, setItem:(k,v) => data.set(k,v), removeItem:k => data.delete(k) };
  const authored = structuredClone(built);
  authored.camp.line.builds[0].cost = 19;
  authored.camp.pets.cost = 32;
  const ops = [off, { op:'part', id:'artStyle', v:'retro' }, on];
  let g = authored;
  for (const c of ops) {
    const edit = keepChanges(R, store, 'grove', g, readEdits(store,'grove')?.history || [], [c]);
    assert.ifError(edit.why);
    g = readEdits(store,'grove').game;
  }
  const replay = readEdits(store,'grove').history.reduce((v,row) => change(v,...row.changes), authored);
  assert.deepEqual(replay, g);
  assert.equal(g.camp.line.builds[0].cost, 19);
  assert.equal(g.camp.pets.cost, 32);
  assert.ifError(undoLast(store,'grove').why);
  const back = readEdits(store,'grove').game;
  assert.equal(back.camp.parts.artStyle, 'retro');
  assert.equal(withParts(back.camp).line.builds.length, 0);
});

test('a new guard, a post or the upgrade prompt must not steal the first companion order', () => {
  for (const g of [built, watch]) {
    const s = withParts(g.camp), visit = fieldVisit(R, s);
    assert.ok(!visit.opening.direct && !visit.opening.attempt.asleep && visit.opening.attempt.hits > 0);
    assert.equal(visit.contact.opened, visit.contact.id);
    assert.ok(visit.wait.waiting && !visit.wait.post && !visit.wait.drift && visit.wait.returned);
    assert.ok(visit.fight.hit.dmg > 0);
  }
});

test('no structures, empty menus or phantom charges. Order, recall, reassign and fight again as the same pet', () => {
  const s = withParts(watch.camp);
  const posts = s.pieces.filter(p => p.kind === 'post');
  const pet = s.pieces.find(p => p.pet);
  const rows = proveNights(R, s, { nights:2, tries:1, secs:90, strategy: {
    tree: s.grow.tree.map(n => n.id),
    prepare({ night, sc, partners, line }) {
      assert.equal(line.build(posts[0].id, built.camp.line.builds[0].id), false);
      if (night === 1) {
        assert.deepEqual(line.targets(), []);
        line.point(posts[0].id);
        assert.equal(line.choice(), null);
        assert.ok(sc.modes.list.some(m => m.id === 'top'));
        meet(sc, partners, { first:pet.id });
      }
      const team = () => partners.readout().roster;
      assert.deepEqual(team().map(p => p.id), [pet.id]);
      assert.equal(team()[0].post, null);
      line.point(posts[1].id);
      assert.deepEqual(line.choice().options.map(o => o.name), [team()[0].name]);
      line.choose(0);
      assert.equal(team()[0].post, posts[1].id);
      assert.deepEqual(line.targets().map(p => p.id), [posts[1].id]);
      assert.match(line.phaseHint('prep', 'body'), /召回/);
      assert.equal(line.station(pet.id, posts[0].id), false);
      line.point(posts[1].id);
      assert.equal(line.choice().options[0].name,'召回');
      line.choose(0);
      assert.equal(team()[0].post, null);
      if (night === 1) assert.ok(partners.equip(pet.id, 'snow'));
      assert.equal(team()[0].skill, 'snow');
      assert.ok(line.station(pet.id, posts[0].id));
    },
  } });
  assert.equal(rows.length, 2);
  for (const row of rows) {
    assert.ok(!row.timedOut && row.pets.roster[0].hits > 0);
    assert.equal(row.put + row.gold.spent.upgrade + row.gold.spent.build, 0);
    assert.ok(row.hero.lv > 1);
  }
  assert.ok(rows[1].tree.includes('heart') && rows[1].enemy > rows[0].enemy);
  const baseline = rows.map(r => ({ ...r, pet:r.pets.roster[0], spent:r.gold.spent }));
  const inspect = rows => reviewExperience(s, {baseline:rows}).items;
  assert.equal(inspect(baseline).find(r => r.id === 'together').status, 'observed');
  assert.equal(inspect([{...baseline[0], put:1}]).find(r => r.id === 'defence').status, 'gap');
  assert.equal(inspect([{...baseline[0], pet:{...baseline[0].pet,hits:0}}]).find(r => r.id === 'together').status, 'unknown');
});

test('hero perks bypass building-only prerequisites without rewriting the original tree', () => {
  const g = structuredClone(built);
  const [tower, hero] = g.camp.grow.tree;
  g.camp.grow.tree = [hero, { ...tower, need: hero.id },
    { ...hero, id: 'both', need: tower.id, builds: tower.builds }];
  const edited = change(g, off);
  const active = withParts(edited.camp);
  assert.deepEqual(active.grow.tree, [hero, { ...hero, id: 'both', need: hero.id }]);
  assert.deepEqual(change(edited, on), g);
});

test('fixed and open-ground defence maps retain hero progression and restore every authored building', () => {
  for (const id of ['snowpost','oasis']) {
    const camp = load(id), to = camp.grow.next.to;
    const g = {camp, dungeons:{[to]:load(to)}};
    const edited = change(g, off);
    for (const raw of [edited.camp, edited.dungeons[to]]) {
      const s = withParts(raw, edited.camp.parts);
      assert.deepEqual(s.line.builds, []);
      assert.ok(s.grow.tree.length && s.grow.tree.every(n => !n.builds && n.hero));
      assert.deepEqual(s.grow.next, raw.grow.next);
    }
    assert.deepEqual(change(edited,on), g);
  }
});
