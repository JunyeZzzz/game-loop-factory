import { abilities, reactions, threats } from './tactics-rules.js';
// Rules shared by initial generation, region rebuilding and targeted edits.
// No game name, level name or list position determines the difficulty.
import { HABITS, MOVES, RAIDS } from './gameplay-brief.js';
import { ELEMENTS } from './graph-brief.js';

const ok=(condition,message)=>{if (!condition) throw new Error('玩法策划 · '+message);};
const int=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const tuple=(v,k)=>Array.isArray(v)&&v.length===k;
const amount=n=>int(n,1,9999);
const gold=n=>int(n,0,9999);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// Both relative designs and absolute editor documents use the same source
// of truth. Refuse contradictory copies rather than ignoring a hand edit.
export function plannedGraph(input) {
  if (!Object.hasOwn(input,'tactics')) return input;
  const {tactics:t,plays}=input, graph={...input.graph};
  const pets=plays?.includes('pets'), td=plays?.includes('td');
  const fields=['funds',...(pets?['hunts','bond']:[]),...(td?['fort','army','sorties']:[])];
  ok(t && Object.keys(t).length===fields.length && fields.every(k=>Object.hasOwn(t,k)), '需要 '+fields.join('、'));
  ok(gold(t.funds),'开局金不合法');
  const set=(key,val)=>{
    ok(!Object.hasOwn(graph,key)||same(graph[key],val),'graph.'+key+' 与 tactics 冲突，请只在 tactics 定义');
    graph[key]=val;
  };
  set('startGold',t.funds);
  if (td) {
    ok(tuple(t.fort,3)&&amount(t.fort[0])&&int(t.fort[1],0,100)&&gold(t.fort[2]),'fort 建塔价、每夜涨幅、奖励');
    ok(tuple(t.army,2)&&t.army.every(r=>tuple(r,3)&&ELEMENTS.includes(r[1])&&RAIDS.includes(r[2])),'army 需要两个有效兵种');
    ok(Array.isArray(t.sorties)&&int(t.sorties.length,1,4),'sorties 需要 1 到 4 波');
    for(const row of t.sorties) ok(tuple(row,3)&&int(row[0],0,(graph.raids??graph.entrances)?.length)
      &&int(row[1],0,2)&&int(row[2],1,12),'波次的入口、兵种或数量超出范围，请核对 entrances');
    set('waves',t.sorties.length);
    set('enemies',t.army.map(a=>a[0]));
  }
  if (pets) {
    ok(tuple(t.bond,4)&&gold(t.bond[0])&&amount(t.bond[1])&&amount(t.bond[2])&&['收齐','成长'].includes(t.bond[3]),'bond 入队金、培养价、招式价、目标');
    ok(Array.isArray(t.hunts)&&int(t.hunts.length,1,6),'hunts 需要 1 到 6 场遭遇');
    for(const r of t.hunts) {
      ok(tuple(r,8)&&HABITS.includes(r[3])&&amount(r[4])&&[r[5],r[6]].every(m=>MOVES.includes(m))&&ELEMENTS.includes(r[7]),'请核对遭遇的行为、生命、招式与属性');
    }
    set('pets',t.hunts.map(r=>r.slice(0,3)));
  }
  return {...input,graph};
}

export function planEncounters(t,data) {
  const [gift,cost,fee]=t.bond;
  Object.assign(data.pets,{gift,cost,xpStep:2,power:.4,sight:16});
  for(const [i,p] of data.partners.entries()) {
    const [,,,habit,foeHp,a,b]=t.hunts[i], {hint,...params}=reactions[habit];
    Object.assign(p,params,{resting:habit==='熟睡',foeHp,dazed:6});
    p.skills=[a,b].map((move,j)=>({
      name:p.skills[j].name+'·'+move,...abilities[move],color:j?p.accent:p.color,
      ...(j?{cost:fee,dmg:abilities[move].dmg+1}:{}),
    }));
  }
}
export function planInvasion(t,data) {
  data.tower.cost=t.fort[0];
  data.harder.hp=t.fort[1]/100;
  data.gold=t.fort[2];
  data.enemies.forEach((e,i)=>{
    const [name,,role]=t.army[i],{move,hp,plate}=threats[role];
    Object.assign(e,{name,move,foeHp:hp,plate});
  });
  data.waves=t.sorties.map(([lane,enemy,budget])=>({
    budget,from:(lane?[data.roads[lane-1]]:data.roads).map(r=>r.name),
    kinds:(enemy?[data.enemies[enemy-1]]:data.enemies).map(e=>e.name),
  }));
}

// Link elemental effects after firstMap assigns stable species ids. Targets
// may belong to a different card, including a guard-only enemy.
export function linkTactics(t,s,layout) {
  // The primary defence decides the combined ending. Preserve the
  // standalone collection verbatim for removal and restoration.
  if (s.pets) {
    s.pets.goal=t.hunts.length;
    s.pets.collectOnly=t.bond[3]==='收齐';
    if(!s.line && s.pets.collectOnly) s.about='按图鉴线索寻找伙伴，集齐即可，培养和学招自选。';
  }
  for (const [type,k] of Object.entries(s.foeKinds)) {
    const hunt=t.hunts?.find(r=>r[1]===k.name);
    if(hunt) {
      k.reaction=hunt[3];
      if(k.reaction==='游走') {
        const z=layout.habitats.find(h=>h.name===k.name).home;
        const gap=Math.min(...layout.zones.filter(q=>q!==z).map(q=>Math.hypot(q.at[0]-z.at[0],q.at[1]-z.at[1])));
        // Turn on the flat part, leaving room for acceleration and knockback.
        k.rangeHome=Math.max(1.5,Math.min(z.radius,gap*.43)*.5);
      }
      if (k.reaction==='蓄爆') k.bolt={every:[3.2,4.6],r:2.6,delay:1.3,dmg:4,knock:5,poise:4,interruptible:true};
      for (const skill of s.pets.kinds[type].skills) skill.beats=hunt[7];
    }
    const raid=t.army?.find(r=>r[0]===k.name);
    if(raid) {
      const [,element,assault]=raid,{speed,gnaw}=threats[assault];
      Object.assign(k,{element,assault,speed,gnaw});
    }
  }
}
