// Measure the built whitebox. Never use a title, style, seed, brief or an
// authored "passed" field to decide whether a new landscape exists.
import { buildLevel, groundBlocked } from './level.js';
import { needsOf } from './world-options.js';
import { MOVE } from './controller.js';
import { roomAt } from './ui.js';
import { withParts } from './parts.js';

const xz = p => [p.at[0], p.at[2]];
const distance = (a,b) => Math.hypot(a[0]-b[0], a[1]-b[1]);
const kinds = (s,k) => s.pieces.filter(p => p.kind === k);
const round = v => Math.round(v * 10) / 10;

// Sample the physical surface independently of its mesh resolution. Ignore
// prop IDs, tiny moves and palette changes. A copy can still be a valid edit.
function landscape(s) {
  const l = buildLevel(s), t = l.terrains[0];
  if (!t) return null;
  const surface = [];
  for (let j=0; j<28; j++) for (let i=0; i<28; i++) {
    const x = t.x0 + t.cell*(t.nx-1)*(i+.5)/28, z = t.z0 + t.cell*(t.nz-1)*(j+.5)/28;
    const h = l.groundAt(x,z);
    surface.push(l.waters.some(w => w.min[0]<x && x<w.max[0] && w.min[2]<z && z<w.max[2] && w.max[1]>h)
      ? 'water' : Math.round(h));
  }
  return surface;
}
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const ground = s => s.pieces.filter(p=>p.kind==='terrain'||p.kind==='water');
function withoutArt(s) {
  const { artStyle, worldStyle, ...parts } = s.parts || {};
  return { ...s, parts };
}

// An approximate similarity warning can find copied worlds. A promise to
// keep a particular feature needs exact checks, even for a small change.
function lostLocks(source, next, mode, locks) {
  const lost = locks.filter(k=>!same(source[k],next[k]));
  if (mode==='style' && !same(withoutArt(source),withoutArt(next))) lost.push('白模或玩法');
  if (mode==='append') {
    for (const k of ['spawn','spawnYaw','line','waves','pets','start','parts','modes','grow','harder']) {
      if (source[k] !== undefined && !same(source[k],next[k])) lost.push(k);
    }
    if (!source.pieces.every(p=>next.pieces.some(q=>same(p,q))) ||
        !source.plays.every(id=>next.plays.includes(id))) lost.push('原有对象或玩法');
    for (const k of ['bodies','foeKinds']) if (Object.entries(source[k]||{}).some(([id,v])=>!same(v,next[k]?.[id]))) lost.push(k);
  }
  if (['reuse','append','edit','style'].includes(mode) && !same(ground(source),ground(next))) lost.push('原地形');
  return [...new Set(lost)];
}
export function compareWorlds(source, next, { mode='new', reason='', locks=[] } = {}) {
  const a = landscape(source), b = landscape(next);
  if (!a || !b) return { status:'unknown', why:'缺少可比较的地形' };
  const match = a.filter((v,i) => v === b[i]).length / a.length;
  const sameGround = match >= .96;
  const kept = reason.trim() && ['reuse','append','edit','style'].includes(mode);
  const lost = lostLocks(source,next,mode,locks);
  const status = lost.length ? 'changed' : kept ? 'retained' : sameGround ? 'review' : 'distinct';
  return { sameGround, overlap:round(100*match), status, lost };
}

// Distances are a conservative walking estimate, never proof a creature
// can be captured. Run the actual controller separately for those claims.
export function reviewWorld(raw, request, { source, mode='new', reason='', locks=[], expect={} } = {}) {
  const s = withParts(raw), l = buildLevel(s), t = l.terrains[0];
  const issues = [], routes = [];
  const needs = needsOf(request.plays);
  const want = request.world || {};
  if (!t) return { issues:['缺少地形'], routes };
  if ([...request.plays].sort().join() !== [...s.plays].sort().join()) issues.push('玩法与愿望不符');
  const start = [s.spawn[0],s.spawn[2]];
  const passable = (x,z) => l.groundAt(x,z) != null && !groundBlocked(l,x,z);
  const queue = [[Math.round(start[0]),Math.round(start[1]),0]], dist = new Map();
  const key = (x,z) => x+','+z;
  if (!passable(...start)) issues.push('出生点受阻');
  dist.set(key(...queue[0]),0);
  const width = (t.nx-1)*t.cell, depth = (t.nz-1)*t.cell;
  for (let j=0; j<queue.length; j++) {
    const [x,z,n] = queue[j], h = l.groundAt(x,z);
    for (const [u,v] of [[x+1,z],[x-1,z],[x,z+1],[x,z-1]]) {
      if (u<t.x0 || u>t.x0+width || v<t.z0 || v>t.z0+depth || dist.has(key(u,v))) continue;
      if (Math.abs(l.groundAt(u,v)-h)>.78 || !passable(u,v)) continue;
      dist.set(key(u,v),n+1);
      queue.push([u,v,n+1]);
    }
  }
  const visit = ([x,z], name, type) => {
    const d = dist.get(key(Math.round(x),Math.round(z)));
    routes.push({name,type, metres:d ?? null});
    if (d == null || !passable(x,z)) issues.push(name+' 需要复核通路');
  };
  const wild = s.pieces.filter(p => p.pet), posts = kinds(s,'post');
  if (needs.has('habitats')) {
    if (!wild.length || (want.habitats && wild.length !== want.habitats)) issues.push('栖息地数量不符');
    for (const p of wild) {
      visit(xz(p),s.pets?.kinds[p.type]?.home || p.id,'habitat');
      if (!s.pets?.kinds[p.type]?.skills?.length) issues.push(p.id+' 没有能用的招式');
      if (distance(xz(p),start)<2 && !want.direct) issues.push('跳过了寻找');
    }
  }
  if (needs.has('habitats') && expect.active && (!wild.length || wild.some(p=>p.resting) || s.pets?.orders!=='field')) issues.push('缺少清醒初遇或当面下令');
  if (!needs.has('habitats') && (wild.length || s.pets)) issues.push('额外加入了捉宠');
  if (!needs.has('guard') && (s.line || s.waves)) issues.push('额外加入了守城');
  const guard = s.line?.guard, lanes = s.line?.lanes || [];
  const waves = s.waves?.table || [];
  if (needs.has('guard')) {
    if (!guard) issues.push('没有守点');
    else {
      visit(guard.at,guard.name,'guard');
      const silhouette = guard.parts || [];
      if (want.landmark==='fire' && !silhouette.some(p=>p.role==='flame')) issues.push('看不到营火');
      if (want.landmark==='beacon' && !silhouette.some(p=>p.at?.[1]>5)) issues.push('缺少高处灯标');
      const [x,z] = guard.at, angle = Math.atan2(x-start[0],z-start[1]);
      if (Math.cos(angle-(l.spawnYaw||0))<.76 || distance(guard.at,start)>19) issues.push('主要守点不在开场正面');
    }
    if (!posts.length || !s.waves?.table?.length || !lanes.length ||
        (want.approaches && lanes.length!==want.approaches)) issues.push('缺少阵位、攻势或指定来路');
    for (const post of posts) visit(xz(post),post.name,'post');
    for (const lane of lanes) {
      const gate = kinds(s,'spawner').find(p=>p.lane===lane.id);
      const arrivals = l.foes.filter(f=>f.wave && f.lane===lane.id);
      if (!gate || !arrivals.length || !arrivals.every(f=>f.from===gate.id)) issues.push(lane.name+' 没有实际出兵');
      if (arrivals.some(f=>!passable(...xz(f)))) issues.push(lane.name+' 出兵队列受阻');
      if (guard && distance(lane.path.at(-1),guard.at)>.5) issues.push(lane.name+' 没有通到守点');
      if (gate && distance(xz(gate),lane.path[0])>.5) issues.push(lane.name+' 入口脱节');
      for (let i=1; i<lane.path.length; i++) {
        const a=lane.path[i-1], b=lane.path[i], n=Math.ceil(2*distance(a,b));
        for(let j=0;j<=n;j++) if(!passable(a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n)) {
          issues.push(lane.name+' 进攻路线受阻'); break;
        }
      }
    }
  }
  if (want.cycle==='watch' && !(s.waves?.watch?.dusk>0 && s.waves.manual)) issues.push('缺少黄昏提醒或主动开战');
  if (want.cycle==='day' && (s.waves?.watch || s.phase==='night')) issues.push('常昼要求未保留');
  if (expect.waves && (waves.length!==expect.waves || new Set(l.foes.filter(f=>f.wave).map(f=>f.wave)).size!==expect.waves)) issues.push('波次不符');
  if (expect.opposite && (!guard || lanes.length!==2 || (lanes[0].path[0][0]-guard.at[0])*(lanes[1].path[0][0]-guard.at[0])>=0)) issues.push('没有从两端来敌');
  const sides = waves.map((_,i)=>new Set(l.foes.filter(f=>f.wave===i+1).map(f=>f.lane)));
  if (expect.crossfire && (sides.length<3 || sides[0].size!==1 || sides[1].size!==1 ||
      [...sides[0]].some(id=>sides[1].has(id)) || sides.at(-1).size<2)) issues.push('缺少轮流进攻或末波夹击');
  const costs = (s.line?.builds || []).filter(b=>b.shoots).map(b=>b.cost);
  if (expect.oneTower && Math.floor(s.start?.gold/Math.min(...costs))!==1) issues.push('开局金钱不符合单塔预算');
  for(const [i,role] of (expect.assaults||[]).entries()) {
    const troops=l.foes.filter(f=>f.wave===i+1);
    if(!troops.length || troops.some(f=>l.foeKinds[f.type]?.assault!==role)) issues.push('第 '+(i+1)+' 波没有按约定派出 '+role);
  }
  if (expect.repeat && (!s.grow?.tree?.length || !s.harder?.hp || !s.waves?.gold)) issues.push('没有跨夜成长或奖励');
  const supplies = kinds(s,'chest');
  for (const c of supplies) {
    const spot = l.spots.find(p => p.id === c.id && p.kind === 'chest');
    const r = spot && roomAt(l.rooms, spot.at);
    const house = r && kinds(s,'house').find(p => p.id === r.id);
    if (!house) { visit(xz(c), c.name || c.id, 'supply'); continue; }
    // The outdoor metre grid sees roofs as occupied and cannot resolve a
    // doorway. Reach a point outside first, then sample the door and the
    // indoor aisle at 15 cm with the character's actual clearance.
    const angle = r.yaw * Math.PI / 180;
    const [u,v] = ({ back: [0,1], left: [-1,0], right: [1,0] })[house.door] || [0,-1];
    const dx = u * Math.cos(angle) + v * Math.sin(angle);
    const dz = v * Math.cos(angle) - u * Math.sin(angle);
    const door = (u ? r.w : r.d) / 2;
    const at = d => [r.at[0]+dx*d, r.at[2]+dz*d];
    const keyName = r.name + ' · ' + (c.name || c.id);
    const outside = at(door + 2.5);
    visit(outside, keyName, 'supply');
    const path = [outside, at(door - .7), xz(spot)];
    let height = l.groundAt(...outside), blocked = house.door === 'none';
    for (let k = 1; k < path.length && !blocked; k++) {
      const a = path[k-1], b = path[k], n = Math.ceil(distance(a,b)/.15);
      for (let j = 1; j <= n; j++) {
        const x = a[0]+(b[0]-a[0])*j/n, z = a[1]+(b[1]-a[1])*j/n;
        const y = l.groundAt(x,z);
        if (y == null || Math.abs(y-height) > MOVE.stepUp ||
            groundBlocked(l,x,z,MOVE.stepUp,{radius:MOVE.radius+MOVE.skin, top:y+MOVE.height})) {
          blocked = true; break;
        }
        height = y;
      }
    }
    if (blocked) issues.push(keyName+' 进屋通路受阻');
  }
  if (expect.supplies!=null && (supplies.length!==expect.supplies || supplies.some(c=>!c.drops?.some(d=>d.gold>0 || d.item)))) issues.push('补给数量或奖励不符');
  if (expect.return && !(needs.has('return') && guard && wild.some(p=>distance(xz(p),guard.at)>s.pets?.sight) && supplies.length)) issues.push('缺少外出与回防的目标');
  if (expect.crossing) {
    // Check accessible land within the river and a real destination on
    // its far side. A label or painted planks cannot establish a crossing.
    const crosses = l.waters.some(w=>wild.some(p=>p.at[2]>w.max[2]) && start[1]<w.min[2] &&
      queue.some(([x,z])=>x>w.min[0]+2 && x<w.max[0]-2 && Math.abs(z-(w.max[2]+w.min[2])/2)<1));
    if (!crosses) issues.push('找不到可过河的桥和对岸目标');
  }
  if (want.landform==='coast' && (!l.waters.length || width<depth*1.4)) issues.push('没有狭长海岸');
  if (want.landform==='valley' && (!l.waters.length || !kinds(s,'terrain')[0].features.some(f=>f.h>3))) issues.push('缺河流或山地');
  if (want.landform==='ridge' && (l.waters.length || !t.h.some(h=>h>3))) issues.push('缺少高地');
  const comparison = source && compareWorlds(source,raw,{mode,reason,locks});
  if (comparison?.status==='review') issues.push('地貌与已有作品近似，不能据此认定新世界');
  if (comparison?.status==='changed') issues.push('未保留 '+comparison.lost.join('、'));
  if (comparison?.status==='unknown') issues.push(comparison.why);
  return {issues:[...new Set(issues)], routes, size:[width,depth], lanes:lanes.length, comparison};
}
