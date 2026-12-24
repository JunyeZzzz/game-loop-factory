// Local edits are patches to the actual saved work. Recompiling the source
// twice gives a narrow before/after delta and detects touched hand edits.
// Never install a regenerated full game over an authored work.
import { buildGraph } from './graph-build.js';
import { readGraph, requirePlan } from './region-graph.js';
import { inspectRoads } from './graph-review.js';
import { GRAPH_VERSION } from './graph-brief.js';

const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function changeRegion(s,c) {
  const spec=s.worldPlan;
  requirePlan(spec?.version===GRAPH_VERSION,'仅自由规划的作品可以局部重建区域');
  requirePlan(Object.keys(c).every(k=>['op','id','lock','height','cover','gold'].includes(k)),'这里只能改一处区域的环境、海拔或补给');
  const next=structuredClone(spec.request);
  const g=next.graph;
  const index=g.zones.findIndex(z=>z[0]===c.id);
  requirePlan(index>=0,'没有叫「'+c.id+'」的区域');
  const locks=new Set(spec.locked);
  if(Object.hasOwn(c,'lock')) {
    requirePlan(typeof c.lock==='boolean' && Object.keys(c).length===3,'锁定与调整区域请分别操作');
    if (c.lock) locks.add(c.id); else locks.delete(c.id);
    if(locks.size) spec.locked=[...locks]; else delete spec.locked;
    return (c.lock?'已锁定':'已解锁')+c.id+'的区域调整';
  }
  requirePlan(!locks.has(c.id),c.id+' 的区域调整已锁定，原作保持不变');
  const row=g.zones[index];
  if(c.cover!==undefined) row[5]=c.cover;
  if(c.height!==undefined) row[4]=c.height;
  if(c.gold!==undefined) {
    const supply=g.supplies?.find(([id])=>id===c.id);
    requirePlan(supply,'这里还没有补给箱');
    supply[1]=c.gold;
  }
  requirePlan(!equal(spec.request,next),'区域没有变化');
  const before=buildGraph(spec.request).camp, after=buildGraph(next).camp;
  for(const key of ['spawn','spawnYaw','line','waves','foeKinds']) {
    requirePlan(equal(before[key],after[key]),'这项调整会改变守点或开局，请另存蓝图重规划');
  }
  const local=p=>p.id?.startsWith('area-'+index+'-') || p.id==='cache-'+index;
  const owned=camp=>camp.pieces.filter(local);
  const old=owned(before), replacement=owned(after);
  const byId=rows=>new Map(rows.map(p=>[p.id,p]));
  const actual=byId(s.pieces);
  const oldById=byId(old), newById=byId(replacement);
  const changed=new Set([...old,...replacement].map(p=>p.id).filter(id=>!equal(oldById.get(id),newById.get(id))));
  for(const id of changed) {
    requirePlan(equal(actual.get(id),oldById.get(id)),'目标对象已有手调，保留原作 '+id);
  }
  const terrain=camp=>camp.pieces.find(p=>p.kind==='terrain');
  if(!equal(terrain(before),terrain(after))) {
    requirePlan(equal(terrain(s),terrain(before)),'地形已经手动改动，无法安全合并');
    Object.assign(terrain(s),terrain(after));
    if(terrain(after).snowLine==null) delete terrain(s).snowLine;
  }
  s.pieces=s.pieces.filter(p=>!changed.has(p.id));
  s.pieces.push(...replacement.filter(p=>changed.has(p.id)));
  for(const id of changed) {
    const role=after.presentation.pieces[id];
    if(role) s.presentation.pieces[id]=role;
    else delete s.presentation.pieces[id];
  }
  const issues=inspectRoads(s,readGraph(next));
  requirePlan(!issues.length,issues.join('，'));
  spec.request=next;
  return '已调整'+c.id+'，其他区域对象和成长保留';
}

// A tactical change may couple several fields (e.g. a warning, a behaviour
// and a stat). Stage all changes on the local copy and compare their old
// values against the actual work, including any manual edits.
export function changeTactics(s,c) {
  const spec=s.worldPlan;
  requirePlan(spec?.version===GRAPH_VERSION && spec.request.tactics,'这份作品没有可调整的遭遇策划');
  const next=structuredClone(spec.request), t=next.tactics, g=next.graph;
  const locks=new Set(spec.locked);
  const checkLock=id=>requirePlan(!locks.has(id),id+' 已锁定');
  const fields=allowed=>requirePlan(Object.keys(c).every(k=>['op','id',...allowed].includes(k)),'请分别调整遭遇、波次或收支');
  requirePlan(c.wave==null||c.id==null,'波次与遭遇请分别调整');
  if (c.wave!=null) {
    fields(['wave','lane','enemy','count']);
    requirePlan(t.sorties&&Number.isInteger(c.wave)&&t.sorties[c.wave-1],'找不到这一波');
    const row=t.sorties[c.wave-1];
    for (const lane of [row[0],c.lane??row[0]]) {
      for(const line of lane?[g.raids[lane-1]]:g.raids) if (line) checkLock(Array.isArray(line)?line[0]:line);
    }
    checkLock(g.start);
    t.sorties[c.wave-1]=[c.lane??row[0],c.enemy??row[1],c.count??row[2]];
  } else if (c.id!=null) {
    fields(['habit','hp','basic','learn','beats']);
    const row=t.hunts?.find(r=>r[0]===c.id);
    requirePlan(row,'这个区域没有野生伙伴');
    checkLock(c.id);
    for(const [k,index] of Object.entries({habit:3,hp:4,basic:5,learn:6,beats:7})) if(k in c) row[index]=c[k];
  } else {
    fields(['funds',...(t.bond?['gift','train','goal','fee']:[]),...(t.fort?['tower','growth','reward']:[])]);
    if('funds' in c) t.funds=g.startGold=c.funds;
    if(t.bond) for(const [i,k] of ['gift','train','fee','goal'].entries()) if(k in c) t.bond[i]=c[k];
    if(t.fort) for(const [i,k] of ['tower','growth','reward'].entries()) if(k in c) t.fort[i]=c[k];
  }
  requirePlan(!equal(spec.request,next),'玩法没有变化');
  const before=buildGraph(spec.request).camp, after=buildGraph(next).camp;
  const change=structuredClone(s);
  const merge=(obj,key,a,b,path)=>{
    if(equal(a,b)) return;
    requirePlan(obj!=null,'当前玩法不可用，先恢复 '+path);
    if(Array.isArray(a) && Array.isArray(b)) requirePlan(Array.isArray(obj[key]) && obj[key].length===a.length,'保留手调的列表 '+path);
    if(a && b && typeof a==='object' && typeof b==='object') {
      for(const field of new Set([...Object.keys(a),...Object.keys(b)])) merge(obj[key],field,a[field],b[field],path+'.'+field);
      // Variable length arrays (mixed waves and multiple entry points).
      if(Array.isArray(b)) obj[key].length=b.length;
      return;
    }
    requirePlan(equal(obj[key],a),'已有手调，保留原作 '+path);
    if(b===undefined) delete obj[key]; else obj[key]=b;
  };
  for(const key of ['about','start','pets','foeKinds','line','waves','harder']) merge(change,key,before[key],after[key],key);
  const byId=new Map(change.pieces.map(p=>[p.id,p]));
  for(const p of before.pieces.filter(p=>p.pet)) {
    const q=after.pieces.find(x=>x.id===p.id);
    const live=byId.get(p.id);
    if(equal(p,q)) continue;
    requirePlan(live?.type===p.type,'找不到原有伙伴 '+p.id);
    merge({live},'live',p,q,p.id);
  }
  change.worldPlan.request=next;
  Object.assign(s,change);
  return c.id?'已调整'+c.id+'的遭遇和招式':c.wave?'已调整第 '+c.wave+' 波':'已调整收支或目标';
}
