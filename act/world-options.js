// Shared by the request form, compiler and creation history.
import { PLAYS } from './plays.js';

export const LAND = { valley:'山谷与河桥', coast:'海堤与群礁', ridge:'高地与岔道' };
export const needsOf = plays => new Set(plays.flatMap(id => PLAYS[id]?.world?.needs || []));

export function worldBrief({title, plays, world:w}) {
  return ['《'+title+'》', plays.map(p=>PLAYS[p].name).join(' + '), LAND[w.landform],
    w.pace==='long'?'远行':'紧凑', w.habitats && w.habitats+' 处栖息地',
    w.approaches && w.approaches+' 路进攻，守'+(w.landmark==='fire'?'营火':'灯塔'),
    w.cycle && (w.cycle==='watch'?'黄昏提醒，开战入夜':'常昼'), '种子 '+w.seed].filter(Boolean).join(' · ');
}
