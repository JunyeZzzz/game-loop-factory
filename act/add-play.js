// Append only the missing play. Keep the authored level, including its ground,
// spawn, inventory, camera and existing actors. firstMap compiles the new
// actors, skills, defences and progression with the same checks as a new work.
import { PLAYS } from './plays.js';
import { PLAY_STARTERS } from './first-example.js';
import { firstMap, TRIAL_NIGHTS } from './first-layout.js';
import { editableField, onLand } from './field-config.js';
import { buildLevel, groundBlocked } from './level.js';
import { slopeAt } from './terrain.js';
import { fillTable } from './spawns.js';
import { GROW } from './mods/grow.js';
import { LINE } from './mods/line.js';
import { CATCH } from './mods/catch.js';

const recipes = {
  pets: {
    fields: ['pets'], label: '加捉宠养成', aliases: ['加捉宠','加上捉宠养成','加上捉宠'], about: '三种野生伙伴要先打晕再收服。可当面下令、等候、召回和培养。',
    occupied: p => p.pet,
    place(d, at) {
      const spots = [[0, 6], [-8, 12], [8, 12]];
      d.pets = { ...d.pets, tracking: 'habitat', orders: 'field', welcome: 'choose' };
      d.partners.forEach((p, i) => Object.assign(p, {
        at: at(...spots[i]), home: ['近郊', '远郊一带', '远郊另一侧'][i], resting: false,
      }));
      return d.partners.map(p => p.at);
    },
  },
  td: {
    fields: ['line', 'waves', ...PLAYS.td.detach.fields], label: '加塔防', aliases: ['加上塔防'],
    about: '两路来敌，能摆塔和路障。守住铜钟后强化，进入下一夜。',
    occupied: p => p.kind === 'post' || p.kind === 'spawner' || p.lane || p.wave,
    place(d, at, across) {
      // A long narrow clearing may fit a transverse defence but have no
      // space behind the player. Never move a saved spawn or flatten it.
      if (across) {
        d.guard.at = at(0,6.5);
        const flanks = [[-4,2],[4,2],[-9,5],[9,5]];
        d.posts.forEach((p,i)=>{ p.at=at(...flanks[i]); });
        d.roads.forEach((r,i)=>{ const sign=i?1:-1; r.path=[at(sign*15,2),at(sign*6,4)]; });
      } else {
        d.guard.at = at(0, -4);
        const posts = [[-4, -1], [4, -1], [-6, 5], [6, 5]];
        d.posts.forEach((p, i) => { p.at = at(...posts[i]); });
        d.roads.forEach((r, i) => { r.path = [at(i ? 7 : -7, 12), at(i ? 3 : -3, 4)]; });
      }
      return [d.guard.at, ...d.posts.map(p => p.at), ...d.roads.flatMap(r => r.path)];
    },
  },
};

export function playOffers(levels) {
  return Object.entries(recipes).flatMap(([id, recipe]) => {
    const play = PLAYS[id];
    if (!levels.length || !levels.every(s => s?.plays?.length === 1 && s.plays[0] === levels[0].plays[0]
      && !s.plays.includes(id) && PLAYS[s.plays[0]]?.detach && editableField(s)
      && !recipe.fields.some(k => s[k] != null) && !s.pieces.some(recipe.occupied)
      && !play.mods.some(k => s.parts?.[k] === false))) return [];
    return [{ id, name: play.name, label: recipe.label, aliases: recipe.aliases, about: recipe.about }];
  });
}

// A clear pin can still strand a wave in a lake. Sample the lanes and the
// whole arrival row, including the expansion already promised by firstMap.
function clearApproach(d, clear) {
  const segment = ([x, z], [u, v]) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(u-x, v-z) * 2));
    for (let i = 0; i <= steps; i++) {
      if (!clear([x+(u-x)*i/steps, z+(v-z)*i/steps])) return false;
    }
    return true;
  };
  const mouths = d.roads.map(({ name, path: [[x,z]] }) => ({ id:name, at:[x,0,z] }));
  const row = fillTable(d.waves, mouths, () => null, undefined, { more:1 + (TRIAL_NIGHTS - 1) * d.harder.more });
  return d.roads.every(r => r.path.every((p, i) => segment(p, r.path[i+1] || d.guard.at))) &&
    row.every(f => segment([f.at[0],f.at[2]], d.roads.find(r => r.name === f.from).path[0]));
}

// The interaction key belongs to the nearest primary action. A guard can
// be physically clear yet its upgrade radius can mask orders after a catch.
function clearInteractions(d, spec) {
  const pets = d.roads ? spec.pieces.filter(p => p.pet).map(p => [p.at[0], p.at[2]]) : d.partners.map(p => p.at);
  const guard = d.roads ? d.guard.at : spec.grow?.at || spec.line.guard.at;
  const posts = d.roads ? d.posts.map(p => p.at) : spec.pieces.filter(p => p.kind === 'post').map(p => [p.at[0], p.at[2]]);
  const radius = spec.grow?.r ?? spec.tune?.grow?.r ?? GROW.r;
  const reach = spec.line?.reach ?? spec.tune?.line?.reach ?? LINE.reach;
  const apart = ([x,z], [u,v], r) => Math.hypot(x-u, z-v) > r;
  const catchRange = spec.tune?.catch?.reach ?? CATCH.reach;
  const clear = (at, gap) => apart(guard, at, radius + gap) && posts.every(p => apart(p, at, reach + gap));
  return (!d.roads || clear(d.spawn, 0)) && pets.every(p => clear(p, catchRange));
}

// Try the authored heading first, then turn the layout, never the player.
// Keep the first habitat outside interaction range, and routes on usable land.
function compile(spec, id) {
  const field = editableField(spec), level = buildLevel(spec);
  const clear = ([x, z]) => onLand(field.size, [x, z]) && !groundBlocked(level, x, z) &&
    level.groundAt(x, z) >= -0.3 && slopeAt(level.terrains[0], x, z) < 32;
  const space = ([x, z]) => !spec.pieces.some(p => p !== field && p.at && !p.wave &&
    Math.hypot(p.at[0] - x, p.at[2] - z) < (p.kind === 'house' ? 5 : 2)) &&
    (!spec.line || Math.hypot(spec.line.guard.at[0] - x, spec.line.guard.at[1] - z) >= 4);
  const d = structuredClone(PLAY_STARTERS[id]);
  d.terrain = { ...d.terrain, size: field.size, hills: [] };
  d.spawn = [spec.spawn[0], spec.spawn[2]];
  const layouts = d.roads ? [[1,0], [1,-5], [.75,0], [.75,-5], [1,-9]]
    : [[1,0], [1.25,0], [1,3], [1.5,0]];
  if (d.roads) layouts[spec.worldPlan ? 'unshift' : 'push']([1,0,true]);
  for (const [scale, shift, across] of layouts) for (const turn of [0, -45, 45, -90, 90, -135, 135, 180]) {
    const a = ((spec.spawnYaw || 0) + turn) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const at = (x, z) => [d.spawn[0] + x*scale*c + (z*scale+shift)*s,
      d.spawn[1] + (z*scale+shift)*c - x*scale*s].map(n => +n.toFixed(2));
    if (!recipes[id].place(d, at, across).every(p => clear(p) && space(p))) continue;
    if (!clearInteractions(d, spec) || (d.roads && !clearApproach(d, clear))) continue;
    return firstMap(d, { prefix: 'add-' + id + '-' });
  }
  throw new Error('出发点周围没有足够的平地，请移动出发点或扩大地形后再加。');
}

// Called on apply's private copy. An error in *any* map rejects the edit.
export function appendPlay(levels, change, added) {
  const { id } = change;
  const offer = playOffers(Object.values(levels)).find(o => o.id === id);
  if (!offer) return { why: '只能给兼容的单玩法作品追加缺少的玩法。请检查已有内容或关闭的部件。' };
  if (Object.keys(change).some(k => k !== 'id' && k !== 'op')) {
    return { why: '追加玩法会接入整份作品。局部调节请另外用部件修改。' };
  }
  for (const [lv, spec] of Object.entries(levels)) {
    let extra;
    try { extra = compile(spec, id); }
    catch (e) { return { why: (spec.title || lv) + '无法加入' + offer.name + '。' + e.message }; }
    const pieces = extra.pieces.filter(p => p.kind !== 'terrain');
    const conflict = pieces.find(p => spec.pieces.some(q => q.id === p.id)) ||
      Object.keys(extra.foeKinds).find(k => Object.hasOwn(spec.foeKinds || {}, k) || Object.hasOwn(spec.bodies || {}, k));
    if (conflict) return { why: (spec.title || lv) + '有同编号的部件，已保留原作。' };
    for (const key of recipes[id].fields) spec[key] = extra[key];
    for (const key of ['bodies','foeKinds']) spec[key] = { ...spec[key], ...extra[key] };
    spec.pieces.push(...pieces);
    spec.plays.push(id);
    spec.addedPlay = id;
    spec.progression = [...new Set([...(spec.progression || []), ...extra.progression])];
    if (extra.waves) {
      spec.waves.flag = 'held:' + lv;
      added.waves.push(lv);
    }
    for (const p of pieces) if (p.pet) added.critters.push({lv, id:p.id});
  }
  return { said: '加入' + offer.name + '。' + offer.about + '守住当夜后单独存进度，关掉新增玩法即可继续原作。' };
}
