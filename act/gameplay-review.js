// Compare a separate, authored intention to the actual persisted / active
// world. Never read the intended targets back from the possibly damaged work.
import { experiencesFor, allExperiences } from './plays.js';
import { abilities, reactions, threats } from './tactics-rules.js';

const sameList=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((x,i)=>x===b[i]);
export function reviewTactics(s,plan,{selected,expected=[]}={}) {
  const t=plan.tactics;
  if(!t) return null;
  const active=selected??plan.plays;
  const issues=[], alternatives=[], connections=[], gaps=[];
  const check=(test,why)=>{if(!test) issues.push(why);};
  check(Array.isArray(s.plays)&&active.length===s.plays.length&&active.every(id=>s.plays.includes(id)),'实际启用的玩法与要求不同');
  const pets=active.includes('pets'), td=active.includes('td');
  if(pets && !t.hunts) issues.push('缺少捉宠策划');
  if(td && !t.sorties) issues.push('缺少守卫策划');
  const plans=experiencesFor(active);
  const declared=allExperiences().filter(x=>plans.includes(x.id));
  for(const x of declared) {
    if(!x.first.length||!x.edit.length) gaps.push(x.name+' · 缺少生成或追改入口');
  }
  for(const id of expected) if(!plans.includes(id)) gaps.push(id+' 没有对应的玩法');
  check(s.start?.gold===t.funds,'开局资金与策划不一致');
  const byName=name=>Object.keys(s.foeKinds||{}).find(k=>s.foeKinds[k].name===name);
  const pieces=s.pieces||[];
  const fees=[];
  if(pets && t.hunts) {
    const [gift,price,fee,goal]=t.bond;
    check(s.pets?.gift===gift && s.pets?.cost===price,'入队或培养收支改变');
    check(s.pets?.orders==='field' && s.pets?.tracking==='habitat','图鉴指路、近身下令或等候丢失');
    if(!td) {
      check(s.pets?.goal===t.hunts.length && s.pets.collectOnly===(goal==='收齐'),'收集目标改变');
      if(goal==='收齐') alternatives.push('只收集也能结算');
    }
    fees.push(['培养',price],['学招',fee]);
    for(const [home,name,element,habit,hp,basic,learn,beats] of t.hunts) {
      const key=byName(name), kind=s.foeKinds?.[key], partner=s.pets?.kinds?.[key];
      const unit=pieces.find(p=>p.pet&&p.type===key), role=reactions[habit];
      check(partner?.home===home&&partner.element===element&&kind?.hp===hp,name+' 的栖息地、属性或野外生命不符');
      check(unit?.behave===role.behave&&unit.notice===role.notice&&unit.wildSpeed===role.wildSpeed&&
        kind?.reaction===habit&&kind.plate===(role.plate||0)&&unit.resting===(habit==='熟睡')&&
        (habit!=='蓄爆'||kind.bolt?.delay>0&&kind.bolt.interruptible),name+' 初遇反应丢失');
      if(habit==='游走') check(kind?.rangeHome>0,name+' 缺少游走边界');
      if(habit==='熟睡') {
        alternatives.push(name+' 主动安排熟睡');
        if(expected.includes('capture')) gaps.push(name+' 未安排先打晕');
      }
      for(const [j,move] of [basic,learn].entries()) {
        const skill=partner?.skills?.[j], a=abilities[move];
        check(skill?.beats===beats&&skill.r===a.r&&skill.every===a.every&&skill.dmg===a.dmg+j&&
          (skill.cost??0)===(j?fee:0)&&skill.pierce===a.pierce&&skill.splash===a.splash&&
          skill.slow?.by===(a.slow?1-a.slow/100:undefined)&&skill.slow?.secs===a.seconds,
          name+' 的'+move+'费用、效果或克制丢失');
      }
      const targets=[
        ...t.hunts.filter(x=>x[1]!==name&&x[2]===beats).map(x=>x[0]),
        ...((td&&t.army)||[]).filter((x,i)=>x[1]===beats&&t.sorties.some(row=>!row[1]||row[1]===i+1)).map(x=>x[0]),
      ];
      connections.push({name,home,basic,learn,beats,targets});
      if(!targets.length) gaps.push(name+' 的克制在当前组合无其他目标');
    }
  }
  if(td && t.army) {
    const [cost,growth,reward]=t.fort;
    fees.push(['建塔',cost]);
    const tower=s.line?.builds?.find(x=>x.id==='turret');
    const upgrade=tower?.upgrades?.find(x=>x.shoots?.pierce);
    check(tower?.cost===cost&&upgrade,'建塔或穿甲升级丢失');
    if(upgrade) fees.push(['穿甲',upgrade.cost]);
    check(s.harder?.hp===growth/100&&s.waves?.gold===reward&&s.grow?.hero&&s.grow.tree?.length,'敌我或人物成长丢失');
    check(s.waves?.manual&&!!s.waves.watch===(plan.graph.cycle==='watch'),'开战时机改变');
    for(const [name,element,role] of t.army) {
      const k=s.foeKinds?.[byName(name)], a=threats[role];
      check(k?.assault===role&&k.element===element&&k.speed===a.speed&&k.plate===a.plate&&k.hp===a.hp&&k.gnaw===a.gnaw,name+' 来敌战法丢失');
    }
    const gates=(plan.graph.entrances??plan.graph.raids).map(r=>pieces.find(p=>p.kind==='spawner'&&p.name===(Array.isArray(r)?r[0]:r))?.id);
    check(s.waves?.table?.length===t.sorties.length&&gates.every(Boolean),'来路或波数改变');
    for(const [i,[lane,enemy,budget]] of t.sorties.entries()) {
      const row=s.waves?.table?.[i], names=enemy?[t.army[enemy-1]]:t.army;
      check(row?.budget===budget&&sameList(row.from,lane?[gates[lane-1]]:gates)&&
        sameList(row.kinds,names.map(r=>byName(r[0]))),'第 '+(i+1)+' 波的来路、敌种或数量改变');
    }
    if(pets) check(pieces.some(p=>p.kind==='post')&&s.pets?.orders==='field','没有伙伴驻守位置或指令');
  }
  const income=(plan.graph.supplies??[]).map(([place,gold])=>({place,gold}));
  for(const {place,gold} of income) check(pieces.some(p=>p.kind==='chest'&&p.name===place+'补给'&&p.drops?.some(d=>d.gold===gold)),place+' 的补给丢失');
  return {issues,gaps,connections,alternatives,economy:{initial:t.funds,income,fees},experiences:plans};
}
