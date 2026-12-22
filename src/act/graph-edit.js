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
