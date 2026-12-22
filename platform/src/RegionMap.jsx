import { useState } from 'react';
import { HABITS, MOVES } from '../../src/act/gameplay-brief.js';
import { readEdits } from '../../src/act/edit.js';
import { workList } from './works.js';
import { studioStore } from './useChat.js';

const terrain={camp:'营地',grove:'林地',grass:'草坡',ore:'矿场',snow:'雪岭',rock:'岩地',harbor:'港口',ruins:'遗迹',beacon:'灯塔'};
const colors={camp:'#e19649',grove:'#5da479',grass:'#b2cc77',ore:'#a697d8',snow:'#e9f5ff',rock:'#a99784',harbor:'#7fcaca',ruins:'#b89b79',beacon:'#ed8166'};

// A design view, independent of the in-game minimap and unexplored markers.
export function RegionMap({graph:g, active, select}) {
  const start=g.zones.find(z=>z[0]===g.start);
  const min=(n)=>Math.min(...g.zones.map(z=>z[n]));
  const max=(n)=>Math.max(...g.zones.map(z=>z[n]));
  const scale=Math.min(350/(max(1)-min(1)||1),195/(max(2)-min(2)||1));
  const positions=new Map(g.zones.map(([name,x,y])=>[name,[222+(x-(max(1)+min(1))/2)*scale,146-(y-(max(2)+min(2))/2)*scale]]));
  function line(rows,color,width,dash) {
    return rows?.map((path,i)=><polyline key={i} fill="none" stroke={color} strokeWidth={width}
      strokeDasharray={dash} strokeLinejoin="round" points={path.map(id=>positions.get(id)?.join(',')).join(' ')} />);
  }
  return <div className="region-map">
    <svg viewBox="0 0 444 294" role="img" aria-label="区域关系图，北方在上" style={{background:g.ground==='water'?'#124c64':'#203f39'}}>
      {g.zones.map(([name,,,r,,kind])=>{
        const [x,y]=positions.get(name);
        return <ellipse key={name} cx={x} cy={y} rx={Math.max(10,scale*(r[0]||r))} ry={Math.max(10,scale*(r[1]||r))} fill={colors[kind]} opacity=".32"/>;
      })}
      {line(g.paths,'#e2edd4',3)}{line(g.bridges,'#7adfff',6)}{line(g.raids?.map(r=>typeof r==='string'?[r,g.guard]:r.length===1?[...r,g.guard]:r),'#ff966e',4,'7 3')}
      {g.zones.map(([id,,,,,kind])=>{
        const [x,y]=positions.get(id);
        return <g key={id} transform={'translate('+x+' '+y+')'} onClick={()=>select?.(id)} style={{cursor:select?'pointer':'default'}}>
          <circle r={id===g.start?10:7} stroke={active===id?'#fff595':'#172e34'} strokeWidth={active===id?4:2} fill={colors[kind]}/>
          <text y="-14" fill="white" stroke="#142f32" strokeWidth="4" paintOrder="stroke" textAnchor="middle" fontSize="14">{id.length>7?id.slice(0,6)+'…':id}</text>
        </g>;
      })}
    </svg>
    {start && <p>出发地 · {start[0]}　环境 · {terrain[start[5]]}　海拔 {start[4]} 米</p>}
    <small>北向上 · {g.zones.length} 区 · 白线为路{g.bridges?.length?' · 蓝线为桥':''}{g.raids?.length?' · 橙线为进攻路线':''}</small>
  </div>;
}

export function RegionEditor({plan,chat}) {
  const g=plan.request.graph;
  const [selected,select]=useState(g.start);
  const [why,warn]=useState('');
  const row=g.zones.find(z=>z[0]===selected)||g.zones[0];
  const id=row[0], locked=!!plan.locked?.includes(id);
  const tactics=plan.request.tactics;
  const hunt=tactics?.hunts?.find(h=>h[0]===id);
  const reward=g.supplies?.find(([name])=>name===id)?.[1];
  const apply=async change=>{
    warn('');
    const result=await chat.keep([{op:'region',id,...change}],'调整区域 · '+id);
    if(result?.why) warn(result.why);
  };
  return <details className="region-edit">
    <summary>查看路线 · 调整区域</summary>
    <RegionMap graph={g} active={id} select={select}/>
    <fieldset disabled={chat.busy||!!chat.pending}>
      <select aria-label="选择区域" value={id} onChange={e=>select(e.target.value)}>
        {g.zones.map(([name])=><option key={name}>{name}</option>)}
      </select>
      <button disabled={chat.busy} type="button" className="btn" onClick={()=>apply({lock:!locked})}>{locked?'解除锁定':'锁定区域'}</button>
      <form key={JSON.stringify([row,reward,locked])} onSubmit={e=>{
        e.preventDefault();
        const form=new FormData(e.currentTarget);
        apply({cover:form.get('cover'),height:Number(form.get('height')),...(reward?{gold:Number(form.get('gold'))}:{})});
      }}>
        <fieldset disabled={locked}>
          <label>环境<select name="cover" defaultValue={row[5]}>{Object.entries(terrain).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
          <label>海拔（米）<input name="height" type="number" required min="0" max="12" defaultValue={row[4]}/></label>
          {reward && <label>补给（金币）<input name="gold" type="number" required min="1" max="9999" defaultValue={reward}/></label>}
          <button className="btn primary">保存区域调整</button>
        </fieldset>
      </form>
    </fieldset>
    {hunt && <form key={JSON.stringify(hunt)} onSubmit={async e=>{
      e.preventDefault();
      const form=new FormData(e.currentTarget);
      const result=await chat.keep([{op:'tactics',id,...Object.fromEntries(form)}],'调整伙伴 · '+hunt[1]);
      warn(result?.why||'');
    }}>
      <strong>{hunt[1]} · {hunt[2]}系 · 克{hunt[7]}</strong>
      <fieldset disabled={locked||chat.busy||!!chat.pending}>
        {[['遭遇','habit',HABITS,3],['入队首招','basic',MOVES,5],['学招','learn',MOVES,6]].map(([title,key,choices,i])=>
          <label key={key}>{title}<select name={key} defaultValue={hunt[i]}>{choices.map(x=><option key={x}>{x}</option>)}</select></label>)}
        <button className="btn primary">保存伙伴调整</button>
      </fieldset>
    </form>}
    {tactics?.sorties && id===g.start && <div>
      <strong>守点 · 开局 {tactics.funds} 金 · 建塔 {tactics.fort[0]} 金</strong>
      {tactics.sorties.map(([lane,enemy,count],i)=><p key={i}>第 {i+1} 波 · {lane?g.raids[lane-1][0]:'全线'} · {enemy?tactics.army[enemy-1][2]:'混编'} {count} 只</p>)}
    </div>}
    <small>锁定会保护本区的环境、海拔、补给和遭遇调整。其他区域可继续编辑。</small>
    {why && <p role="alert">{why}</p>}
  </details>;
}

export function GraphInput({value,write,busy}) {
  const [saved]=useState(()=>workList(studioStore).flatMap(w=>{
    const plan=readEdits(studioStore,w.id)?.game?.camp?.worldPlan;
    return plan?.version===2?[{id:w.id,name:w.name,request:plan.request}]:[];
  }));
  return <>
    <p>粘贴模型生成的蓝图，或从已有作品的区域设计另起一份。后续数值手调与进度留在原作。</p>
    {saved.length>0 && <select aria-label="带入区域设计" value="" disabled={busy} onChange={e=>{
      const source=saved.find(w=>w.id===e.target.value);
      if(source) write(JSON.stringify(source.request,null,2));
    }}><option value="">从已有作品带入…</option>{saved.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select>}
    <textarea aria-label="区域蓝图 JSON" rows={8} value={value} onChange={e=>write(e.target.value)} maxLength={32000} disabled={busy} />
    <div className="firstactions"><small>只在本机编译并检查，不需要密钥。</small><button type="submit" className="btn primary" disabled={busy||!value.trim()}>按蓝图建造</button></div>
  </>;
}
