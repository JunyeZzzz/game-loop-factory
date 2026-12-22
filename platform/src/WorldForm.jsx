import { useState } from 'react';
import { workList } from './works.js';
import { studioStore } from './useChat.js';
import { readEdits } from '../../src/act/edit.js';
import { PLAYS } from '../../src/act/plays.js';
import { LAND, needsOf } from '../../src/act/world-options.js';

const cards = Object.values(PLAYS).filter(p=>p.world);
const loops = Object.fromEntries([...cards.map(p=>[p.id,p.name]),
  [cards.map(p=>p.id).join(','), cards.map(p=>p.name).join(' + ')]]);
const roll = () => Math.floor(Math.random()*999999)+1;
export const blankWorld = () => ({title:'', loops:cards.map(p=>p.id).join(','), landform:'valley', seed:roll(),
  pace:'long', habitats:4, approaches:2, cycle:'watch', landmark:'fire'});

export function planOf(v) {
  const plays=v.loops.split(','), needs=needsOf(plays);
  return {title:v.title.trim() || LAND[v.landform], plays, ...(v.artStyle ? {parts:{artStyle:v.artStyle}} : {}), world:{
    landform:v.landform, seed:Number(v.seed), pace:v.pace,
    ...(needs.has('habitats')?{habitats:Number(v.habitats)}:{}),
    ...(needs.has('guard')?{approaches:Number(v.approaches),cycle:v.cycle,landmark:v.landmark}:{}),
  }};
}

// Only copy the original knobs and drawing. Never send a saved game, its
// progress, its layout, or a destination storage key into first generation.
function savedChoices() {
  return workList(studioStore).flatMap(w=>{
    const camp=readEdits(studioStore,w.id)?.game?.camp;
    const q=camp?.worldPlan?.request;
    if (camp?.worldPlan?.version!==1 || !q?.world || !Array.isArray(q.plays)) return [];
    const key=cards.filter(p=>q.plays.includes(p.id)).map(p=>p.id).join(',');
    if (!key || !Object.hasOwn(loops,key)) return [];
    const choices=blankWorld();
    for(const k of Object.keys(choices)) if(typeof q.world[k]===typeof choices[k]) choices[k]=q.world[k];
    return [{...choices,loops:key,from:w.name,source:w.id,title:w.name.slice(0,30)+' · 新图',artStyle:camp.parts?.artStyle}];
  });
}

export function WorldForm({ value:v, change, busy }) {
  const [sources] = useState(savedChoices);
  const set = (k,val) => change({...v,[k]:val});
  const select = (name,k,options) => <label>{name}
    <select value={v[k]} onChange={e=>set(k,e.target.value)}>
      {Object.entries(options).map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select>
  </label>;
  const { plays, world } = planOf(v);
  return <fieldset className="world-form" disabled={busy}>
    {sources.length>0 && <label className="world-source">从哪里开始
      <select value={v.source || ''} onChange={e=>change(sources.find(s=>s.source===e.target.value) || blankWorld())}>
        <option value="">空白世界</option>
        {sources.map(s=><option key={s.source} value={s.source}>重规划 · {s.from}</option>)}
      </select>
    </label>}
    {v.from && <p>带入《{v.from}》首版的创作选择和当前画风。可以改地形和玩法，原作、手调和进度留在原处。</p>}
    <label>游戏名<input maxLength={36} placeholder={LAND[v.landform]} value={v.title} onChange={e=>set('title',e.target.value)}/></label>
    {select('玩法','loops',loops)}
    {select('地形','landform',LAND)}
    {select('路程','pace',{short:'紧凑',long:'远行'})}
    {world.habitats && select('栖息地','habitats',{2:'两处',3:'三处',4:'四处',5:'五处'})}
    {world.approaches && <>
      {select('敌人来路','approaches',{1:'一路',2:'两路',3:'三路'})}
      {select('守住','landmark',{fire:'营火台',beacon:'引航灯塔'})}
      {select('昼夜','cycle',{watch:'开战入夜',day:'常昼'})}
    </>}
    <label>地图种子<input type="number" min={1} max={999999} required value={v.seed} onChange={e=>set('seed',e.target.value)} /></label>
    <button type="button" className="btn" onClick={()=>set('seed',roll())}>换个种子</button>
    <p>{plays.map(p=>PLAYS[p].world.action).join('。')}。相同选择和种子可重建同一张图，每次保存都新建作品。</p>
    <button type="submit" className="btn primary">{v.from?'重新规划为新作':'生成新世界'}</button>
  </fieldset>;
}
