// A rehearsal is a trace of facts and rendered responses. It has no power to
// approve a game or to change the user's selection of mechanics.
import { SCENES, CUES } from '../src/act/cues.js';
import fs from 'node:fs';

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
  let last = -1;
  for (const [i, e] of events.entries()) {
    if (!e || !Object.hasOwn(CUES, e.key) || !id(e.subject) || !Number.isSafeInteger(e.frame) || e.frame < last)
      return [...gaps, '事件缺少来源或时间倒流'];
    last = e.frame;
    if (!omitted.has(e.key) && !replies.has(i)) gaps.push(e.key + ' 缺反馈');
    if (e.key === 'strike' && !events.slice(0, i).some(s =>
      s.key === 'fire' && s.subject === e.subject && id(e.target) && s.target === e.target && s.frame === e.frame))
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

export function sceneReport(file) {
  let record;
  try { record = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return ['缺少连续操作记录']; }
  const gaps = [];
  if (!sha(record?.runtime)) return ['缺运行版本'];
  for (const [scene, { name }] of Object.entries(SCENES)) {
    const row = record.scenes?.[scene];
    for (const device of ['desktop', 'touch']) {
      const run = row?.[device];
      if (run?.device !== device) gaps.push(name + ' 缺 ' + device + ' 操作记录');
      if (device === 'touch' && (!run?.muted || !run?.reduced)) gaps.push(name + ' 缺静音减弱动效对照');
      const spec = { scene, work: row?.work, runtime: record.runtime };
      for (const issue of sceneGaps(spec, run)) gaps.push(name + ' ' + device + ' ' + issue);
    }
  }
  return gaps;
}
