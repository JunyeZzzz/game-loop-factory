// A rehearsal is a trace of facts and rendered responses. It has no power to
// approve a game or to change the user's selection of mechanics.
import { ART_SETS } from '../src/act/art-set.js';
import { SCENES, CUES } from '../src/act/cues.js';
import { digest } from './review-receipt.mjs';
import fs from 'node:fs';
import path from 'node:path';

const id = s => typeof s === 'string' && !!s.trim();
const sha = s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const list = v => Array.isArray(v) ? v : [];

// The selection is external to the measured run. An edited report cannot excuse
// an omitted beat. Quoted exceptions apply only to this work and its chosen scene.
export function sceneGaps(spec, run) {
  const scene = Object.hasOwn(SCENES, spec?.scene) && SCENES[spec.scene];
  if (!scene || !sha(spec.work) || !sha(spec.runtime) || !run ||
      run.scene !== spec.scene || run.runtime !== spec.runtime || run.work !== spec.work)
    return ['缺少对应作品、运行版本或场景'];
  const gaps = [];
  const omitted = new Set();
  for (const choice of list(spec.omit)) {
    if (choice?.by !== 'user' || !id(choice.request) || !scene.sequence.includes(choice.key))
      gaps.push('简化缺少创作者选择或范围');
    else omitted.add(choice.key);
  }
  const needed = scene.sequence.filter(k => !omitted.has(k));
  if (!needed.length) gaps.push('没有选定的实玩过程');
  const events = list(run.events);
  const replies = new Map();
  for (const r of list(run.rendered)) {
    const e = events[r?.seq];
    if (!e || replies.has(r.seq) || r.fx !== CUES[e.key]?.fx || r.subject !== e.subject ||
        r.target !== e.target || r.frame !== e.frame || (run.muted && r.sound))
      gaps.push('误报、重复、对象或帧不符、静音仍发声');
    else replies.set(r.seq, r);
  }
  // Older recordings paired fire and strike in one frame. With actual
  // flight, the first body hit may be someone other than the aimed target.
  const airborne = new Map(), fired = new Set();
  let last = -1;
  for (const [i, e] of events.entries()) {
    if (!e || !Object.hasOwn(CUES, e.key) || !id(e.subject) || !Number.isSafeInteger(e.frame) || e.frame < last)
      return [...gaps, '事件缺少来源或时间倒流'];
    last = e.frame;
    if (!omitted.has(e.key) && !replies.has(i)) gaps.push(e.key + ' 缺反馈');
    if (e.projectile != null) {
      if (!Number.isSafeInteger(e.projectile) || e.projectile<1) gaps.push('飞行物编号无效');
      if (e.key==='fire') {
        if(fired.has(e.projectile)) gaps.push('同一发重复出手');
        fired.add(e.projectile);
        airborne.set(e.projectile,e.subject);
      } else if(e.key==='strike' || e.key==='deflect') {
        if (!id(e.target) || airborne.get(e.projectile)!==e.subject ||
            !Number.isFinite(e.elapsed) || e.elapsed<=0) gaps.push('缺少同一发箭的出手或飞行时间');
        airborne.delete(e.projectile);
      }
    } else if (e.key === 'strike' && !events.slice(0, i).some(s =>
      s.key === 'fire' && s.projectile==null && s.subject === e.subject && id(e.target) && s.target === e.target && s.frame === e.frame))
      gaps.push('没有对应开火就命中');
    if (e.key === 'hold' && run.outcome !== 'held') gaps.push('未守住却报捷');
  }
  // Keep possible paths separate when two actors or towers appear in the same run.
  const progress = new Map();
  for (const [seq, e] of events.entries()) {
    if (!replies.has(seq)) continue;
    // Victory belongs to the whole defense. The prior shots must come from a tower we built.
    const actors = e.key === 'hold' && progress.size ? progress.keys() : [e.subject];
    for (const who of actors) {
      const i = progress.get(who) || 0;
      if (needed[i] === e.key) progress.set(who, i + 1);
    }
  }
  if (![...progress.values()].includes(needed.length)) gaps.push('同一对象缺步骤或顺序不符 ' + needed.join(' → '));
  if (!id(run.next)) gaps.push('未观察下一步');
  return gaps;
}

// The three full rehearsals have stricter requirements than an author's
// custom scene. These observations come from the live state and screen.
function observed(scene, run) {
  const o = run?.observations;
  if (!o) return false;
  if (scene === 'motion') {
    const firstHit = list(run.events).findIndex(e => e?.key === 'impact');
    return firstHit > 0 && run.events.slice(0, firstHit).filter(e => e?.key === 'swing').length >= 2 &&
      o.missed === true && o.before > o.after && o.after >= 0 && o.moved > 0.7;
  }
  if (scene === 'defense') return o.wave === 2 && o.of === o.wave && o.held === true && o.lost === false && o.hp > 0;
  const [x, y] = list(o.point);
  const [left, top] = list(o.menu);
  const [a, , b] = list(o.left);
  const [c, , d] = list(o.stayed);
  const missed = list(run.events).some((e, i, ev) => e?.key === 'escape' &&
    ev.slice(0, i).some(f => f?.key === 'daze' && f.subject === e.subject) &&
    ev.slice(i + 1).some(f => f?.key === 'join' && f.subject === e.subject));
  return missed && x > 0 && x < o.viewport?.width && y > 0 && y < o.viewport?.height &&
    (x < left || y < top) && Math.hypot(c - a, d - b) < 0.05 && o.apart > 3 && o.recalled < o.apart;
}

export function rehearsalGaps(record) {
  const gaps = [];
  if (!sha(record?.runtime)) return ['缺运行版本'];
  for (const [scene, { name }] of Object.entries(SCENES)) {
    const row = record.scenes?.[scene];
    for (const device of ['desktop', 'touch']) {
      const run = row?.[device];
      if (run?.device !== device) gaps.push(name + ' 缺 ' + device + ' 操作记录');
      if (device === 'touch' && (run?.muted !== true || run?.reduced !== true)) gaps.push(name + ' 缺静音减弱动效对照');
      if (device === 'desktop' && (run?.muted !== false || run?.reduced !== false || !list(run.rendered).some(r => r?.sound)))
        gaps.push(name + ' 缺正常动效与发声记录');
      if (!observed(scene, run)) gaps.push(name + ' ' + device + ' 缺实战结果或后续操作');
      const spec = { scene, work: row?.work, runtime: record.runtime };
      for (const issue of sceneGaps(spec, run)) gaps.push(name + ' ' + device + ' ' + issue);
    }
  }
  return gaps;
}

// SU.41 pre-dates blade sampling and the interactive catalogue. Keep that
// receipt reproducible, and require stronger evidence for new rehearsals.
export function craftGaps(record) {
  const gaps = rehearsalGaps(record);
  for (const device of ['desktop', 'touch']) {
    const cuts = list(record?.scenes?.motion?.[device]?.rendered).filter(r => r?.fx === 'arc');
    if (!cuts.some(r => Number.isInteger(r.bladeSamples) && r.bladeSamples >= 2 && r.bladeSamples <= 14))
      gaps.push(device + ' 缺剑刃连续采样');
    const gallery = record?.scenes?.companion?.[device]?.observations?.gallery;
    const visible = image => Number.isInteger(image?.count) && image.count > 250 && Number.isFinite(image.sum) && image.sum > 0;
    if (!visible(gallery?.front) || !visible(gallery?.side) || gallery.front.sum === gallery.side.sum)
      gaps.push(device + ' 缺图鉴模型或转动前后画面相同');
    if (!Number.isInteger(gallery?.paid) || gallery.paid <= 0 || !Number.isInteger(gallery.before) ||
        gallery.before < 1 || gallery.after !== gallery.before + 1)
      gaps.push(device + ' 缺图鉴培养扣款或等级变化');
  }
  return gaps;
}

export function sceneReport(file, revision, { craft = false, drawings = false, pixels = false, suite = false, startup = false } = {}) {
  let record;
  try { record = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return ['缺少连续操作记录']; }
  if (revision !== undefined && digest(record) !== revision) return ['记录与计划中的实测版本不符'];
  if (startup) return startupGaps(record);
  if (suite) return suiteGaps(record);
  if (pixels) return pixelGaps(record);
  if (drawings) return drawingGaps(record);
  return craft ? craftGaps(record) : rehearsalGaps(record);
}

// One runtime, two input paths per scene, and a baseline at both quality tiers.
// Reuse the same combat, journal, payment, recall and defense checks as SU.42.
export function editionGaps(samples, checks, failure) {
  const runtime = samples?.runtime;
  if (!sha(runtime) || failure?.runtime !== runtime || checks?.runtime !== runtime) return ['整套表现的运行版本不一致'];
  const gaps = [], scenes = {};
  const costs = list(samples.runs);
  for (const scene of Object.keys(SCENES)) {
    const pair = scenes[scene] = {};
    for (const edition of ['coast','lunar']) {
      const run = list(checks.checks).find(r => r?.scene === scene && r.edition === edition);
      if (!run || !['desktop','touch'].includes(run.device)) {
        gaps.push(scene + ' ' + edition + ' 缺整套实玩');
        continue;
      }
      pair.work ??= run.work;
      pair[run.device] = run;
      if (scene === 'companion') {
        const [away, back] = list(run.observations?.gallery?.changes);
        if (back?.id !== edition || away?.id === edition || !away?.image?.count || !back.image?.count ||
          away.image.sum === back.image.sum) gaps.push(edition + ' 缺图鉴原地换装');
      }
    }
    for (const low of [false,true]) for (const id of ['valley','coast','lunar']) {
      const row = costs.find(r => r?.level === scene && r.low === low && r.id === id);
      if (!(row?.calls > 0 && row.triangles > 0 && row.kit > 0 && list(row.frames).length >= 16))
        gaps.push(scene + ' ' + id + (low ? ' 省电' : ' 标准') + ' 缺开销对照');
    }
  }
  if (!list(failure.failed).includes('lunar.glb') || !list(failure.loaded).includes('coast.glb')
    || !Array.isArray(failure.errors) || failure.errors.length) gaps.push('缺加载失败后的切换记录');
  return [...gaps, ...craftGaps({ runtime, scenes })];
}

export function editionReport(file, revision) {
  let records;
  try {
    records = [file, ...['checks.json','failure.json'].map(f => path.join(path.dirname(file), f))]
      .map(f => JSON.parse(fs.readFileSync(f, 'utf8')));
  } catch { return ['缺整套表现记录']; }
  if (digest(records) !== revision) return ['整套实测与计划版本不符'];
  return editionGaps(...records);
}

// Costs and independent theme switching are observable. Whether styles are
// distinct or appealing is a separate human judgement, never inferred here.
export function drawingGaps(record) {
  if (!sha(record?.runtime) || record.theme !== 'valley') return ['缺同一主题画风对照'];
  const gaps=[], rows=list(record.samples);
  for (const [scene,id] of [['defense','cel'],['motion','ink'],['companion','pixel']]) {
    const run=list(record.checks).find(r=>r?.scene===scene);
    if (run?.edition!=='valley'||run.drawing?.active!==id||run.drawing.id!==id||run.drawing.state!=='ready'
      || !observed(scene,run)) gaps.push(scene+' 缺实际画风下的连续操作');
    else gaps.push(...sceneGaps({scene,work:run.work,runtime:record.runtime},run));
    for (const low of [false,true]) {
      const shots=rows.filter(s=>s?.level===scene&&s.low===low);
      const base=shots.find(s=>s.id==='original');
      for (const style of ['original','cel','ink','pixel']) {
        const row=shots.find(s=>s.id===style);
        if (!row||row.theme!==record.theme||row.work!==run?.work||list(row.at).length!==3||
            !row.at.every((v,i)=>Number.isFinite(v)&&v===base?.at?.[i])||
            !(row.calls>0&&row.triangles>0&&row.width>0&&row.height>0&&list(row.frames).length>=8)||
            (style==='original'?row.bytes!==0:!(row.bytes>0))) gaps.push(scene+' '+style+' 缺同地点、同作品和同档位记录');
        if (scene==='motion'&&row&&(style==='pixel'? !row.sprite||row.fov===base?.fov : row.sprite||row.fov!==base?.fov))
          gaps.push(style+' 角色或镜头未切换');
      }
    }
  }
  for (const low of [false,true]) for (const theme of ['coast','plain','lunar','valley']) {
    const item=list(record.switches).find(s=>s?.low===low&&s.theme===theme);
    const base=rows.find(s=>s?.level==='motion'&&s.low===low&&s.id==='original');
    if (item?.id!=='pixel'||item.active!==(theme==='plain'?'original':'pixel')||
        list(item.feet).length!==3||item.feet.some((v,i)=>v!==base?.at?.[i])) {
      gaps.push(theme+' 未保留画法或位置');
    }
  }
  return gaps;
}

// New captures must start without any art. SU.46/47's archived reports retain
// their original scope. Both the live run and --collect check this before export.
export function whiteboxGaps(controls, styles) {
  const runs = list(controls?.runs), gaps = [];
  const plain = runs.find(run => run?.id === 'plain');
  if (!plain) return ['缺白模镜头对照'];
  const matches = (a, b, n) => list(a).length === n && list(b).length === n &&
    a.every((x, i) => Number.isFinite(x) && Number.isFinite(b[i]) && Math.abs(x - b[i]) < .03);
  for (const id of ['plain', 'original', ...styles]) {
    const run = runs.find(r => r?.id === id);
    for (const key of ['base', 'tilt', 'outward', 'zoom']) {
      const shot = run?.[key], ref = plain[key];
      if (!shot || !ref || shot.art !== (id === 'plain' ? 'plain' : 'valley') ||
          !matches(shot.from, shot.controller, 3) || !matches(shot.from, ref.from, 3) ||
          !matches(shot.dir, ref.dir, 3) || !matches(shot.enemy, ref.enemy, 2) ||
          !matches(shot.feet, ref.feet, 3)) gaps.push(id + ' 偏离白模 ' + key);
    }
  }
  return gaps;
}

// Compare like-for-like cold starts. Device timing is an observation, not a
// universal frame or latency budget. Missing input or a hidden game fails.
// These two immutable captures predate the canyon set. Current builds
// always need evidence for every shipping set.
const originalSuite=['cel','ink','pixel','retro'];
const suiteStyles=runtime=>runtime==='5baa5bcd401da4c60d34debcec5dad2259efb66af51f45fafcf058716615ad10' ||
  runtime==='3bad741561e93c0920a8e9b1a25a5408d0fc9abecd4cccdcbf5b50f24bd7ebc7'
  ? originalSuite : Object.keys(ART_SETS);

export function startupGaps(record) {
  const { controls, baseline, current } = record || {};
  if (!sha(current?.runtime) || controls?.runtime !== current.runtime || !sha(controls.work) ||
      !sha(baseline?.runtime) || baseline.runtime === current.runtime ||
      !sha(current.work) || baseline.work !== current.work || !current.network?.downloadThroughput ||
      digest(current.network) !== digest(baseline.network || {}) || !current.viewport?.width ||
      digest(current.viewport) !== digest(baseline.viewport || {}) || current.browser !== baseline.browser)
    return ['缺同场同条件的冷启动对照'];
  const gaps = whiteboxGaps(controls, suiteStyles(current.runtime));
  const base = list(controls.runs).find(r => r?.id === 'plain');
  if (!(base?.tilt?.renderPitch - base?.base?.renderPitch > .15 && base.tilt.dist - base.zoom?.dist > 1.5))
    gaps.push('缺白模转动与缩放');
  for (const sample of [baseline, current]) {
    for (const kind of ['plain', 'cel', 'gallery']) {
      const rows = list(sample.runs).filter(r => r?.kind === kind);
      if (rows.length < (kind === 'gallery' ? 1 : 3)) gaps.push(kind + ' 缺冷启动样本');
      for (const { ms, requests, bytes } of rows) {
        if (!(requests > 0 && bytes > 0)) gaps.push(kind + ' 缺传输量');
        if (kind === 'gallery') {
          if (!(ms?.photos > 0) || (sample === current && ms.ready != null)) gaps.push('静态对照未独立加载');
        } else if (!(ms?.ready > 0 && ms.uncovered >= ms.ready && ms.press >= ms.uncovered &&
            ms.moved >= ms.press && (kind === 'cel' ? ms.art >= ms.ready : !ms.art))) {
          gaps.push(kind + ' 缺实际移动或绘制时间');
        }
      }
    }
  }
  return gaps;
}

// SU.46 requires the same input to reach the rendered camera. The original
// drawing study intentionally records a locked camera and cannot satisfy this.
export function pixelGaps(record,styles=['pixel','retro']) {
  const {runtime,controls} = record || {};
  if (!sha(runtime) || record.theme!=='valley' || controls?.runtime!==runtime || !sha(controls.work))
    return ['缺像素版同输入与同版本对照'];
  const gaps=[],rows=list(record.samples),runs=list(controls.runs);
  const finite=(a,n)=>list(a).length===n&&a.every(Number.isFinite);
  const close=(a,b,eps=.001)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<eps;
  const same=(a,b,n)=>finite(a,n)&&finite(b,n)&&a.every((v,i)=>close(v,b[i],.03));
  const ref=runs.find(r=>r?.id==='original');
  for (const id of ['original',...styles]) {
    const run=runs.find(r=>r?.id===id);
    if (!run || !ref) {gaps.push(id+' 缺镜头实测');continue;}
    for (const key of ['base','tilt','outward','zoom']) {
      const a=run[key],b=ref[key];
      if (!a||!b||!close(a.pitch,a.renderPitch)||!close(a.dist,b.dist)||
          !same(a.from,b.from,3)||!same(a.dir,b.dir,3)||!same(a.enemy,b.enemy,2)||
          !same(a.feet,ref.base?.feet,3)) gaps.push(id+' 镜头或站位偏离原版 '+key);
    }
    if (!(run.tilt?.renderPitch-run.base?.renderPitch>.15 && run.tilt?.dist-run.zoom?.dist>1.5 &&
        finite(run.zoom.from,3)&&finite(run.tilt.from,3)&&!same(run.zoom.from,run.tilt.from,3))) {
      gaps.push(id+' 俯角或滚轮输入未生效');
    }
    if (id==='original') continue;
    const poses=list(run.poses);
    for (const pose of ['guard','swing','roll']) {
      if (!poses.some(p=>p?.pose===pose&&p.glove&&finite(p.at,3)&&(pose==='roll'||p.sword)))
        gaps.push(id+' 缺手部和武器姿态 '+pose);
    }
    const first=poses.find(p=>p?.pose==='guard');
    if (!first || !poses.some(p=>p?.pose==='swing' && !same(first.at,p.at,3)) || !(run.arc?.bladeSamples>=2))
      gaps.push(id+' 缺实际剑刃运动');
  }
  for (const scene of ['motion','companion','defense']) {
    for (const style of styles) {
      const run=list(record.checks).find(s=>s?.scene===scene && s.drawing?.active===style);
      const touch=scene==='companion';
      if (!run||run.device!==(touch?'touch':'desktop')||run.edition!=='valley'||run.drawing.id!==style||
          run.drawing.state!=='ready'||!observed(scene,run)||run.reduced!==touch||run.muted!==touch||
          (scene==='motion' && run.work!==controls.work)){
        gaps.push(style+' 缺独立实玩 '+scene);continue;
      }
      gaps.push(...sceneGaps({scene,runtime,work:run.work},run));
      if(scene==='motion'&&!list(run.rendered).some(e=>e?.fx==='arc'&&e.bladeSamples>=2))gaps.push(style+' 缺刀光采样');
      const gallery=run.observations?.gallery;
      if(touch&&!(gallery?.front?.count>250&&gallery.side?.count>250&&gallery.front.sum!==gallery.side.sum&&
          gallery.paid>0&&gallery.after===gallery.before+1))gaps.push(style+' 缺旋转和培养');
      for(const low of [false,true]){
        const atLevel=rows.filter(r=>r?.low===low&&r.level===scene);
        const base=atLevel.find(r=>r.id==='original'), r=atLevel.find(r=>r.id===style);
        if (!r||!base||r.theme!==record.theme||r.work!==run.work||base.work!==run.work||
            !same(r.at,base.at,3)||!close(r.fov,base.fov)||!r.articulated||
            !(r.calls>0&&r.bytes>0&&r.triangles>0&&list(r.frames).length>=8)||
            (style==='retro'&&scene==='companion'&&!(r.steppedParts>0))) gaps.push(style+' 缺同场实测 '+scene);
        if (scene!=='motion') continue;
        for(const theme of ['coast','plain','lunar','valley']){
          const item=list(record.switches).find(s=>s?.id===style&&s.low===low&&s.theme===theme);
          if(item?.active!==(theme==='plain'?'original':style)||!same(item.feet,base?.at,3))
            gaps.push(style+' 换主题时位置或画风丢失 '+theme);
        }
      }
    }
  }
  return gaps;
}

// Reuse the camera/hand and per-style operation checks. A loaded pack alone
// cannot vouch for a raised weapon, real feedback, or a usable collection.
export function suiteGaps(record) {
  const styles=suiteStyles(record?.runtime), gaps=pixelGaps(record,styles);
  if(gaps.length)return gaps;
  const plates=new Set();
  for(const sample of record.samples){
    if(sample.id==='original'){
      if(sample.adorned||sample.weaponArt)gaps.push('原版仍留着画风部件');
    } else if(sample.weaponArt!==sample.id||!(sample.adorned>0)){
      gaps.push(sample.id+' 未按画质应用造型 '+sample.level);
    }
  }
  for(const drawing of styles){
    const kit=ART_SETS[drawing];
    for(const [scene,fx] of [['motion','sparks'],['companion','blossom'],['defense','flare']]){
      const run=record.checks.find(s=>s.scene===scene&&s.drawing.active===drawing);
      const {adorned,weaponArt}=run.drawing;
      if(!(adorned>0) || weaponArt!==drawing)gaps.push(drawing+' 缺角色或装备 '+scene);
      if(!run.rendered.some(e=>e.fx===fx&&e.motif===kit.strike) ||
        scene==='motion'&&!run.rendered.some(e=>e.fx==='arc'&&e.bladeSamples>=2&&e.motif===kit.strike))
        gaps.push(drawing+' 缺实际绘制的效果 '+scene);
      if(run.instrument!==kit.voice || (!run.muted && !run.rendered.some(e=>e.sound)))
        gaps.push(drawing+' 缺配套声部 '+scene);
      if(scene!=='companion')continue;
      const plate=run.plate, [alternate,restore]=list(plate?.swaps);
      const other=record.checks.find(x=>x.scene==='companion'&&x.drawing?.active===alternate?.id);
      if(!sha(plate?.image)||plate.overflow<0||!(plate.overflow<=1)||!sha(alternate?.image)||
        other?.plate?.image!==alternate.image||alternate.image===plate.image ||
        alternate.id===drawing||restore?.id!==drawing||restore.image!==plate.image)gaps.push(drawing+' 缺图鉴切换对照');
      plates.add(plate?.image);
    }
  }
  if(plates.size!==styles.length)gaps.push('图鉴场景重复');
  return gaps;
}
