// One reproducible route, not a claim that a player can guess where to go.
// We know the coordinates. Getting there, observing, hitting, recruiting and
// paying must use the same inputs, navmesh and rules as a real game.
import { makeScene, run } from './sim.js';
import { fAction, fSpot, fTarget } from './mods/index.js';
import { CATCH } from './mods/catch.js';
import { BEHAVE } from './behave.js';
import { actorsForMap } from './mapview.js';
import { actionFor, management } from './actions.js';

const distance = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const round = (n) => +n.toFixed(2);

// Reopen from a closed page. Roster values alone cannot show what was visible.
// Only copy visible text, not the buttons' callbacks.
function revisit(sc, partners, tryTraining) {
  const { hasBag, command } = management(sc.world, sc.mods);
  const tap = actionFor('bag', 'tap', { hasBag, hasOrders: !!command });
  const info = { hasBag, action: tap?.id, label: tap?.name, weapon: sc.cb.hero.wpn?.name,
    equipped: sc.world.state.equip.weapon, catalog: sc.world.items.size };
  const pet = partners.readout().roster[0];
  if (!pet || command !== partners) return info;
  command.open();
  try {
    const options = partners.choice()?.options || [];
    info.menu = options.map((o) => o.name);
    const i = options.findIndex((o) => o.name.startsWith(pet.name + ' · '));
    if (i >= 0) {
      partners.choose(i);
      const view = partners.choice();
      if (view) info.detail = { title: view.title, about: view.about || '', options: view.options.map(({ name, text }) => ({ name, text })) };
      // Use the displayed action, and only in a disposable, independent run.
      // A level number is not evidence that the pet's capabilities changed.
      if (tryTraining && view) {
        const option = view.options.findIndex((o) => o.name.startsWith('培养一级'));
        const read = ({ lv, hpMax, dmg, every }) => ({ gold: sc.world.state.wallet.gold, lv, hpMax, dmg, every });
        const before = read(pet);
        if (option >= 0) partners.choose(option);
        const after = partners.readout().roster.find((r) => r.id === pet.id);
        info.training = { available: option >= 0, before, after: after && read(after) };
      }
    }
  } finally { partners.cancel(); }
  return info;
}

export function meet(sc, partners, { count = 1, first, seek = false, missFirst = false, inspect = false, tryTraining = false, command = true, partnerOnly = false } = {}) {
  const wild = sc.cb.foes.filter((f) => f.pet && !f.gone);
  const timeline = [];
  run(sc, 0.1);
  const seen = new Set(partners.readout().seen);
  const discovered = new Map(wild.filter((f) => seen.has(f.type)).map((f) => [f.id, round(sc.cb.time)]));
  const report = { wild: wild.length, seen: seen.size,
    unobstructed: wild.filter((f) => sc.cb.clearLine(sc.cb.hero, f)).length,
    markers: actorsForMap(sc.cb, sc.ch.feet).filter((m) => m.wild).length, timeline };
  const left = [...wild];
  while (left.length && timeline.length < count) {
    const d = (f) => distance(sc.ch.feet, f.ch.feet);
    const unspotted = seek && timeline.length ? left.filter((f) => !seen.has(f.type)) : [];
    const next = unspotted.length ? unspotted : left;
    const f = !timeline.length && first ? left.find((a) => a.id === first) : next.sort((a, b) => d(a) - d(b))[0];
    if (!f) break;
    left.splice(left.indexOf(f), 1);
    const step = { id: f.id, name: f.name, asleep: !!f.asleep, distance: round(d(f)), hits: 0, missed: 0 };
    const from = [...f.ch.feet]; let travelled = 0; let moving = 0;
    let aimed = false; let stunned = false;
    const waitForEscape = missFirst && !timeline.length && !f.asleep;
    // Bound the strategy, not the creator's design. A missed capture is
    // reported separately from an unreachable habitat.
    for (let i = 0; i < 300 && !f.gone && sc.cb.hero.hp > 0; i++) {
      const here = [...sc.ch.feet]; const then = [...f.ch.feet];
      const now = round(sc.cb.time);
      const team = partners.readout();
      if (!f.obscured && team.seen.includes(f.type) && !discovered.has(f.id)) discovered.set(f.id, now);
      if (command && !aimed && !f.asleep && !f.obscured && team.roster.length) {
        aimed = partners.focus(team.roster[0].id, f.id);
      }
      const nav = d(f) > CATCH.reach ? sc.cb.nav.for(sc.ch.T) : null;
      const path = nav && !nav.straight(here, then) ? nav.path(here, then) : null;
      const via = path?.points.find((p) => distance(here, p) > 0.65);
      const trace = run(sc, 0.2, (t, ch) => {
        if (f.gone) return {};
        if (waitForEscape && f.dazed > 0) stunned = true;
        if (stunned && !(f.dazed > 0) && !step.retry) step.retry = { hp: f.hp, distance: round(d(f)), hits: 0 };
        const target = via || f.ch.feet;
        const x = target[0] - ch.feet[0]; const z = target[2] - ch.feet[2]; const len = Math.hypot(x, z);
        const ready = f.dazed > 0 || f.asleep;
        const stop = via ? 0.25 : f.obscured ? 0.75 : ready ? CATCH.reach - 0.1 : 1.15;
        return { move: len > stop ? [x / len, z / len] : [0, 0], sprint: true,
          camYaw: Math.atan2(x, z), talk: (!waitForEscape || step.missed > 0) && ready && d(f) < CATCH.reach && t < 0.08,
          attack: !partnerOnly && !ready && d(f) < 2.2 && t < 0.08 };
      });
      let last = here;
      moving += distance(then, f.ch.feet);
      for (const frame of trace) {
        travelled += distance(last, frame.feet); last = frame.feet;
        for (const e of frame.mods || []) {
          if (e.type === 'skill' && e.to === f.id && e.dmg > 0 && e.by.startsWith('ally:')) step.partnerHit ??= e;
          if (e.type === 'spotted-wild' && !discovered.has(e.id)) discovered.set(e.id, round(now + frame.t));
          if (e.id === f.id && e.type === 'escaped') {
            step.missed++;
            if (waitForEscape && step.missed === 1) step.wokeAt = round(now + frame.t);
          }
        }
        if (frame.events?.some((e) => e.type === 'hit' && e.to === f.id)) {
          step.hits++;
          if (step.wokeAt != null && step.retry && step.retry.seconds == null) step.retry.hits++;
        }
        if (frame.events?.some((e) => e.type === 'dazed' && e.to === f.id)) {
          step.dazedAt = round(now + frame.t);
          if (waitForEscape) step.firstDazedAt ??= step.dazedAt;
          if (step.wokeAt != null && step.retry && step.retry.seconds == null) step.retry.seconds = round(step.dazedAt - step.wokeAt);
        }
        const joined = frame.mods?.find((e) => e.type === 'caught' && e.id === f.id);
        if (joined) {
          step.joinedAt = round(now + frame.t);
          step.feedback = joined.text;
          step.choices = partners.choice()?.options.map((o) => o.name) || [];
          partners.cancel(); // the player chose to continue
          break;
        }
      }
    }
    Object.assign(step, { seenAt: discovered.get(f.id), walked: round(travelled), movement: round(moving), displacement: round(distance(from, f.ch.feet)) });
    if (step.joinedAt == null) step.stop = sc.cb.hero.hp <= 0 ? '人物倒地' : '这条路线在试跑时间内没能捉住';
    timeline.push(step);
    if (step.joinedAt == null) break;
  }
  report.caught = partners.readout().caught.length;
  if (inspect) report.management = revisit(sc, partners, tryTraining);
  return report;
}

// Start at spawn, including any free starter. A separate retry run deliberately
// seeks an awake animal. Never substitute that run for the player's first input.
export function fieldVisit(R, camp) {
  const sc = makeScene(R, camp, { combat: true });
  try {
    const pets = sc.mods.find((m) => m.id === 'pets');
    const choose = (prefix) => {
      const i = pets.choice()?.options.findIndex((o) => o.name.startsWith(prefix));
      if (!(i >= 0)) return false;
      pets.choose(i);
      return true;
    };
    run(sc, 0.1);
    const target = fTarget(sc.mods);
    const opening = { prompt: fAction(sc.mods), id: target?.candidate?.() };
    if (opening.id) {
      const frame = run(sc, 1 / 60, () => ({ talk: true }))[0];
      opening.direct = frame.mods.some((e) => e.type === 'caught' && e.id === opening.id);
      pets.cancel();
    }
    const visit = { opening };
    if (!pets.readout().roster.length) {
      opening.attempt = meet(sc, pets).timeline[0];
    }
    const first = pets.readout().roster[0];
    if (!first) return visit;
    const read = () => pets.readout().roster.find((p) => p.id === first.id);
    run(sc, 0.2);
    const contact = visit.contact = { id: first.id, name: first.name, prompt: fAction(sc.mods), label: fSpot(sc.mods)?.name };
    if (fTarget(sc.mods) === pets) {
      run(sc, 1 / 60, () => ({ talk: true }));
      contact.opened = pets.readout().detail;
      contact.title = pets.choice()?.title;
    }
    const book = () => {
      pets.cancel();
      pets.open();
      return choose(first.name + ' · ') && pets.readout().detail === first.id;
    };
    if (!pets.choice()) book();
    const at = read().at;
    if (choose('留在原地')) {
      // Travel horizontally away from this individual. A blocked walk cannot
      // demonstrate separation, even if a label says the companion stayed.
      const dx = sc.ch.feet[0] - at[0], dz = sc.ch.feet[2] - at[2];
      const d = Math.hypot(dx, dz);
      const move = d ? [dx / d, dz / d] : [1, 0];
      run(sc, 1, () => ({ move }));
      const left = read();
      const wait = visit.wait = { id: first.id, waiting: !!left.waiting, post: left.post,
        separation: round(distance(left.at, sc.ch.feet)), drift: round(distance(at, left.at)) };
      wait.recalled = book() && choose('召回跟随');
      run(sc, 0.2);
      wait.returned = !read().waiting && !read().post && distance(read().at, sc.ch.feet) <= BEHAVE.followNear;
    }
    pets.cancel();
    const opponent = sc.cb.foes.find((f) => f.pet && !f.gone && !f.asleep);
    if (opponent) {
      const next = meet(sc, pets, { first: opponent.id, partnerOnly: true }).timeline[0];
      visit.fight = { id: first.id, opponent: opponent.id, hit: next?.partnerHit, stop: next?.stop };
    }
    return visit;
  } finally { sc.cb.nav.dispose(); sc.phys.world.free(); }
}

/** Independent fresh world. Let the first awake target recover before trying again. */
export function retryEncounter(R, camp) {
  const first = camp.pieces?.find((p) => p.pet && !p.resting) || camp.pieces?.find((p) => p.pet);
  if (!first || !camp.pets) return null;
  const sc = makeScene(R, camp, { combat: true });
  try {
    const partners = sc.mods.find((m) => m.id === 'pets');
    if (!partners) return null;
    return meet(sc, partners, { first: first.id, missFirst: true, inspect: true, tryTraining: true });
  } finally {
    try { sc.cb.nav.dispose(); } finally { sc.phys.world.free(); }
  }
}

export function collect(R, camp) {
  const sc = makeScene(R, camp, { combat: true });
  try {
    const pets = sc.mods.find((m) => m.id === 'pets');
    const report = meet(sc, pets, { count: pets.readout().goal, inspect: true });
    const team = pets.readout().roster;
    if (team.length) {
      const moves = (pet) => camp.pets.kinds[pet.type].skills.slice(1).find((s) => s.cost <= sc.world.state.wallet.gold);
      const pet = team.find(moves);
      if (pet) pets.equip(pet.id, moves(pet).id);
      else if (!pets.readout().complete) pets.train(team[0].id);
      run(sc, 0.1);
    }
    const { roster, complete, goal } = pets.readout();
    return { ...report, complete, goal, roster: roster.map(({ id, lv, skill, hits }) => ({ id, lv, skill, hits })) };
  } finally {
    try { sc.cb.nav.dispose(); } finally { sc.phys.world.free(); }
  }
}
