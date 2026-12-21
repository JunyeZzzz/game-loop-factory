import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { firstMap } from '../src/act/first-layout.js';
import { FIRST_STARTERS } from '../src/act/first-example.js';
import { fieldVisit } from '../src/act/first-journey.js';
import { proveNights } from '../src/act/hold.js';
import { apply, checkBuild, firstPrompt, hintsOf, keepChanges, remakeAndKeep } from '../src/act/remake.js';
import { readEdits, undoLast, writeEdits } from '../src/act/edit.js';
import { playSaveSlot, playSwitches, withParts } from '../src/act/parts.js';
import { playOffers } from '../src/act/add-play.js';
import { workFile, parseWork } from '../platform/src/works.js';

await R.init();
const load = id => JSON.parse(fs.readFileSync(new URL('../src/act/levels/' + id + '.json', import.meta.url)));
function solo(id) {
  const camp = load(id), to = camp.grow?.next?.to;
  return { camp, dungeons: to ? { [to]: load(to) } : {} };
}
const memory = () => {
  const m = new Map();
  return { getItem:k => m.get(k) ?? null, setItem:(k,v) => m.set(k,v), removeItem:k => m.delete(k) };
};
const change = id => [{ op:'addPlay', id }];
const toggle = (game, id, v) => {
  const batch = playSwitches(game.camp).find(p => p.id === id).parts.map(id => ({ op:'part', id, v }));
  const next = apply(game.camp.name, game, batch);
  assert.ifError(next.why);
  assert.deepEqual(checkBuild(game.camp.name, next.game), []);
  return next.game;
};

test('append companions through editing, keep both defence maps and isolate the old save after reopen', async () => {
  const game = solo('snowpost'), store = memory(), name = game.camp.name;
  game.camp.parts.artStyle = 'retro';
  game.camp.waves.gap = 8;
  const original = structuredClone(game);
  assert.ok(writeEdits(store, name, { game, history:[], brief:'保留两图的布防和成长' }));
  assert.ok(hintsOf(game.camp, Object.values(game.dungeons)).includes('加捉宠养成'));
  assert.match(firstPrompt(name, game, '加捉宠'), /可追加捉宠养成.*"op":"addPlay","id":"pets"/);
  const r = await remakeAndKeep(R, store, name, game, [], '加捉宠', {
    answer: () => ({ changes:change('pets') }),
  });
  assert.ifError(r.why);
  assert.deepEqual(r.titles, [game.camp.title, game.dungeons.snowpass.title]);
  assert.equal(r.added.critters.length, 6);
  assert.deepEqual(game, original);
  const file = workFile({ id:name, name:'雪野追踪' }, r.game);
  assert.ifError(file.why);
  const reopened = parseWork(file.body).game;
  assert.deepEqual(reopened, r.game);
  for (const [a,b] of [[game.camp, reopened.camp],[game.dungeons.snowpass, reopened.dungeons.snowpass]]) {
    for (const k of ['line','waves','parts','spawn','modes','start','grow','harder']) assert.deepEqual(b[k],a[k],k);
    assert.deepEqual(b.pieces.slice(0,a.pieces.length),a.pieces);
    assert.deepEqual(b.progression,[...a.progression,'pets']);
    const { opening, contact, wait, fight } = fieldVisit(R,b);
    assert.ok(!opening.direct && !opening.attempt.asleep && opening.attempt.hits > 0 && opening.attempt.joinedAt);
    assert.equal(contact.opened, opening.attempt.id);
    assert.ok(wait.waiting && wait.drift === 0 && wait.separation > 3 && wait.recalled && wait.returned);
    assert.ok(fight.hit.dmg > 0);
  }
  const back = toggle(reopened, 'pets', false), onlyPets = toggle(reopened, 'td', false);
  assert.deepEqual(withParts(back.camp).pieces,game.camp.pieces);
  assert.deepEqual(withParts(back.camp).progression,game.camp.progression);
  assert.equal(withParts(onlyPets.camp).grow, undefined);
  assert.deepEqual(toggle(back, 'pets', true),reopened);
  assert.equal(playSaveSlot(name, back.camp), name);
  assert.equal(new Set([back, onlyPets, reopened].map(g => playSaveSlot(name, g.camp))).size,3);
  assert.deepEqual(apply(name, original, readEdits(store,name).history[0].changes).game, reopened);
  assert.ifError(undoLast(store,name).why);
  assert.deepEqual(readEdits(store,name).game,original);
  assert.deepEqual(readEdits(store,name).history,[]);
});

test('adding a defence keeps the authored opening and training. Both waves get past the lake and a new night starts', () => {
  const game = solo('grove'), name = game.camp.name;
  game.camp.pets.orders = 'menu';
  game.camp.pets.cost = 32;
  const r = keepChanges(R, memory(), name, game, [], change('td'));
  assert.ifError(r.why);
  const s = r.game.camp;
  assert.deepEqual(s.pets,game.camp.pets);
  assert.deepEqual(s.start,game.camp.start);
  assert.deepEqual(s.pieces.slice(0,game.camp.pieces.length),game.camp.pieces);
  assert.deepEqual(r.added.waves,[name]);
  assert.equal(s.waves.flag,'held:' + name);
  const posts = s.pieces.filter(p => p.kind === 'post');
  const rows = proveNights(R, s, { nights:2, tries:1, secs:65, strategy:{
    plan: () => posts.map(p => ({post:p.id, what:s.line.builds[0].id})),
  } });
  assert.equal(rows.length,2);
  assert.ok(rows.every(r => r.held && r.put && r.gold.spent.build > 0));
  assert.ok(rows[1].enemy > rows[0].enemy);
  const back = toggle(r.game, 'td', false);
  assert.equal(playSaveSlot(name, back.camp), name);
  const active = withParts(back.camp);
  assert.deepEqual(active.pieces,game.camp.pieces);
  assert.ok(!active.waves && !active.line && !active.grow);
  const visit = fieldVisit(R,active);
  assert.ok(visit.opening.direct && visit.wait.returned);
  assert.deepEqual(toggle(back, 'td', true),r.game);
});

test('independent first works keep their local identifiers, geometry, deliberate shortcuts and subsequent edits', () => {
  for (const {data} of FIRST_STARTERS.filter(x => x.data.plays?.length === 1)) {
    const camp = firstMap(data), id = camp.plays.includes('pets') ? 'td' : 'pets';
    const result = apply(camp.name, {camp, dungeons:{}}, change(id));
    assert.ifError(result.why);
    const g = result.game;
    assert.deepEqual(checkBuild(camp.name,g),[]);
    assert.deepEqual(g.camp.pieces.slice(0,camp.pieces.length),camp.pieces);
    for(const k of ['foeKinds','bodies']) for(const key in camp[k]) assert.deepEqual(g.camp[k][key],camp[k][key]);
    assert.deepEqual(playOffers([g.camp]),[]);
    const edited = apply(camp.name,g,[{op:'set',of:'pets',id:camp.name,k:'cost',v:42}]);
    assert.ifError(edited.why);
    const solo = toggle(edited.game,id,false);
    const restored = toggle(solo,id,true);
    assert.equal(restored.camp.pets.cost,42);
    assert.deepEqual(restored,edited.game);
  }
});

test('bad destinations and conflicting or duplicate additions never write a partial revision', () => {
  const game = solo('oasis'), store = memory(), name = game.camp.name;
  const fail = (g, changes) => {
    const before = structuredClone(g);
    const r = keepChanges(R,store,name,g,[],changes);
    assert.ok(r.why);
    assert.deepEqual(g,before);
    assert.equal(readEdits(store,name),null);
    return r.why;
  };
  fail(game,change('td'));
  fail(game,change('other'));
  fail(game,[...change('pets'),...change('pets')]);
  fail(game,[{op:'addPlay',id:'pets',level:name}]);
  const conflict = structuredClone(game);
  conflict.dungeons.oasis2.foeKinds = { 'add-pets-kind1': {base:'dog'} };
  assert.match(fail(conflict,change('pets')),/同编号/);
  game.dungeons.oasis2.pieces.push({kind:'water',at:[0,-1,0],size:[150,50,150]});
  assert.match(fail(game,change('pets')),/平地/);
});
