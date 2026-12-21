// Whole-play edits must keep working through the real editor and reopening,
// not just in an isolated simulation that removed the same content by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { firstMap } from '../src/act/first-layout.js';
import { FIRST_EXAMPLE } from '../src/act/first-example.js';
import { fieldVisit } from '../src/act/first-journey.js';
import { reviewExperience } from '../src/act/experience.js';
import { apply, checkBuild, firstPrompt, hintsOf, keepChanges, remakeAndKeep } from '../src/act/remake.js';
import { readEdits, undoLast } from '../src/act/edit.js';
import { partsOf, playSaveSlot, playSwitches, withParts } from '../src/act/parts.js';
import { withGame } from '../src/act/trip.js';
import { workFile, parseWork } from '../platform/src/works.js';
import { withoutPlay } from '../scripts/experience-audit.mjs';

await R.init();
const level = (id) => JSON.parse(fs.readFileSync(new URL('../src/act/levels/' + id + '.json', import.meta.url)));
const original = () => ({ camp: firstMap({ ...FIRST_EXAMPLE, plays: ['td', 'pets'],
  pets: { ...FIRST_EXAMPLE.pets, orders: 'field' } }), dungeons: {} });
const changes = (s, play, v) => playSwitches(s).find((p) => p.id === play).parts.map((id) => ({ op: 'part', id, v }));
const memory = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
};

test('solo edit, reopen, restore and undo keep field orders, hit effects and changes to the retained play', async () => {
  const game = original(), source = structuredClone(game), store = memory();
  const { name } = game.camp;
  const off = changes(game.camp, 'td', false);
  assert.match(firstPrompt(name, game, '关掉塔防'), /关掉整套塔防/);
  const first = keepChanges(R, store, name, game, [], off);
  assert.ifError(first.why);
  const switched = readEdits(store, name);
  assert.equal(switched.history.length, 1);
  assert.deepEqual(switched.history[0].changes, off);
  const solo = withParts(switched.game.camp);
  assert.deepEqual(solo.plays, ['pets']);
  assert.deepEqual(solo.progression, ['pets']);
  assert.ok(!solo.grow && !solo.harder && !solo.line && !solo.waves);
  const edited = await remakeAndKeep(R, store, name, switched.game, switched.history, '培养费用改成 32 金', {
    answer: async () => ({ changes: [{ op: 'set', of: 'pets', id: name, k: 'cost', v: 32 }] }),
  });
  assert.ifError(edited.why);
  const portable = workFile({ id: name, name: '按原路返回' }, edited.game);
  assert.ifError(portable.why);
  const { game: reopened } = parseWork(portable.body);
  const restore = changes(reopened.camp, 'td', true);
  assert.match(firstPrompt(name, reopened, '恢复塔防'), /恢复整套塔防/);
  const back = keepChanges(R, store, name, reopened, readEdits(store, name).history, restore);
  assert.ifError(back.why);
  assert.deepEqual(game, source);
  const expected = structuredClone(game);
  expected.camp.pets.cost = 32;
  assert.deepEqual(back.game, expected);
  for (const current of [reopened, back.game]) {
    const active = withParts(current.camp);
    const review = reviewExperience(active, { visit: fieldVisit(R, active) });
    for (const id of ['petContact', 'waitHere', 'petFight']) {
      assert.equal(review.items.find((r) => r.id === id)?.status, 'observed', id);
    }
  }
  assert.ifError(undoLast(store, name).why);
  assert.deepEqual(readEdits(store, name).game, edited.game);
});

test('both maps use the same declarations and independent progress even if the play order changes', () => {
  const game = { camp: level('beacon'), dungeons: { moonpass: level('moonpass') } };
  const name = game.camp.name;
  const slots = new Set([playSaveSlot(name, game.camp)]);
  for (const [remove, retain] of [['td', 'pets'], ['pets', 'td']]) {
    const off = changes(game.camp, remove, false);
    const { game: draft } = apply(name, game, off);
    assert.deepEqual(checkBuild(name, draft), []);
    const key = playSaveSlot(name, draft.camp);
    slots.add(key);
    assert.equal(playSaveSlot(name, { ...draft.camp, plays: [retain, remove] }), key);
    const first = withParts(draft.camp);
    const second = withParts(withGame(draft.dungeons.moonpass, draft.camp));
    assert.deepEqual(first.plays, [retain]);
    assert.deepEqual(second.plays, [retain]);
    const { parts, ...active } = first;
    assert.deepEqual(active, withoutPlay(game.camp, remove));
    const rows = partsOf(name, draft);
    if (retain === 'pets') {
      assert.equal(first.grow, undefined);
      assert.equal(second.grow, undefined);
      assert.equal(rows.find((r) => r.id === 'grow').state, 'none');
      assert.doesNotMatch(hintsOf(draft.camp, [draft.dungeons.moonpass]).join(), /多来一波/);
    } else {
      assert.equal(first.grow.next.to, 'moonpass');
      assert.deepEqual(second.line, game.dungeons.moonpass.line);
      assert.equal(second.pets, undefined);
      assert.equal(rows.find((r) => r.id === 'catch').state, 'none');
      const bounty = structuredClone(draft);
      const ranch = level('ranch');
      const target = ranch.pieces.find((p) => p.catch);
      bounty.camp.pieces.push({ ...target, id: 'prize' });
      bounty.camp.foeKinds[target.type] = ranch.foeKinds[target.type];
      bounty.camp.items.push(ranch.items.find((i) => i.id === target.catch));
      assert.deepEqual(checkBuild(name, bounty), []);
      assert.equal(partsOf(name, bounty).find((r) => r.id === 'catch').state, 'on');
      assert.ok(withParts(bounty.camp).pieces.some((p) => p.id === 'prize'));
      assert.doesNotMatch(hintsOf(draft.camp, [draft.dungeons.moonpass]).join(), /捉精灵|醒着/);
    }
    assert.deepEqual(apply(name, draft, changes(draft.camp, remove, true)).game, game);
  }
  assert.equal(slots.size, 3);
  assert.equal(playSaveSlot(name, game.camp), name);
});

test('partial removal and removing the last play cannot overwrite the work. Deliberate simplifications survive', () => {
  const game = original(), store = memory();
  const s = game.camp;
  s.pets.orders = 'menu';
  s.parts = { hook: false };
  const off = changes(s, 'td', false);
  const save = (actions) => keepChanges(R, store, s.name, game, [], actions);
  assert.match(save(off.slice(0, 1)).why, /一起切换塔防/);
  assert.match(save([...off, ...changes(s, 'pets', false)]).why, /至少保留一种玩法/);
  assert.equal(readEdits(store, s.name), null);
  const one = save(off);
  assert.ifError(one.why);
  assert.equal(withParts(one.game.camp).pets.orders, 'menu');
  assert.equal(playSaveSlot(s.name, s), s.name);
  assert.deepEqual(apply(s.name, one.game, changes(s, 'td', true)).game, game);
  assert.deepEqual(playSwitches(level('grove')), []);
});
