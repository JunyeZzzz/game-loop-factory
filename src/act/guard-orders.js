// Only a new design goes through this step. Edits, imports and simulations
// never allocate funds or change the author's chosen army.
import { num } from './edit.js';
import { COVERS } from './graph-brief.js';
import { PIERCE_COST, threats } from './tactics-rules.js';

export const deployments=['自由','混编',...Object.keys(threats)];
export const ordersPrompt=`从原话单独提取明说的防守要求。不要替玩家决定强弱。没有指定的数字写 0，其他写「自由」。只回 JSON。
opening 是原话开局够建的塔数，price 是原话每座塔的单价。金额和数量不要混淆，不要自己定价格。price 与 amount 只能从最后的 quotes 数组中选择，0 表示由策划根据用途定。
site 为有明确补给需求的地名，必须从候选区域选，没指定填自由。cover 是该处原话要求的环境，遗迹 ruins，矿区 ore，雪地 snow，林地 grove，草地 grass，岩地 rock，营火 camp，港口 harbor，灯塔 beacon。amount 只能填原句明确写出的每箱金币金额。箱子数量不是金币金额。只说有钱、几箱或者一袋都填 0。
分别判断补给用途。build 指拿到补给后要能再建塔。upgrade 指拿到补给后要能升级原塔。要求在这两种用途之间做选择时两项都填 true，没说用途时两项都填 false。
units 每波一个战法，按先后顺序选 ${deployments.join('/')}。只写原话指定的战法。没提兵种就逐波写自由。
merge 看最后的 repeated 数组。只要里面有地名就填 true，表示同一地点合并成一个入口。只有空数组或原话要求另有桥和分支时填 false。`;

export function orderOptions(plan,text) {
  // Ground quoted amounts in monetary units. A count of chests, towers
  // or attackers cannot be used as a literal price.
  const quotes=[...new Set([0,...[...text.matchAll(/(\d+|[一二两三四五六七八九十]+)\s*(?:个|枚|块)?(?:金币|金|钱|元)/gu)]
    .map(m=>num(m[1])).filter(money)])];
  const {branches,entrances}=plan.graph;
  const repeated=branches.filter(b=>entrances.some(e=>b[0]===e[0]));
  const sites=branches.filter(b=>!repeated.includes(b)).map(b=>b[0]);
  return {sites,waves:plan.tactics.sorties.length,repeated:repeated.map(r=>r[0]),quotes};
}
function need(value,reason) {if(!value) throw new Error(reason);}
const money=n=>Number.isInteger(n)&&n>=0&&n<=9999;
export function applyOrders(plan,orders,text) {
  const {opening,price,site,cover,amount,build,upgrade,units,merge}=orders||{};
  const {sites,waves,quotes}=orderOptions(plan,text);
  need(quotes.includes(price)&&quotes.includes(amount),'报价须来自原句的货币金额，未指定填 0');
  need(money(opening)&&opening<=9&&money(price)&&money(amount)&&typeof merge==='boolean','检查开局塔数、报价、补给和入口');
  need(typeof build==='boolean'&&typeof upgrade==='boolean'&&['自由',...sites].includes(site)&&['自由',...COVERS].includes(cover),'检查补给位置、环境与用途');
  need(Array.isArray(units)&&units.length===waves&&units.every(u=>deployments.includes(u)),'逐波填写战法');
  const out=structuredClone(plan), {graph:g,tactics:t}=out;
  if(merge) g.branches=g.branches.filter(b=>!g.entrances.some(e=>
    b.length===8&&e.length===7&&e.every((v,i)=>v===b[i<3?i:i+1])));
  if(price) t.fort[0]=price;
  else if(opening&&Math.floor(t.funds/t.fort[0])!==opening) t.fort[0]=Math.floor(t.funds/opening);
  const cost=t.fort[0];
  need(!opening||Math.floor(t.funds/cost)===opening,'单价和起始资金无法满足开局塔数');
  if(site==='自由') need(!amount&&cover==='自由'&&!build&&!upgrade,'请先规划补给所在的独立区域');
  // A place alone is not a reward. Do not invent a one-gold chest
  // when neither the design nor a stated purchase calls for a deposit.
  else if(amount||build||upgrade||g.supplies.some(r=>r[0]===site)) {
    const targets=g.branches.filter(b=>b[0]===site);
    need(targets.length===1,'补给地点需要唯一的名字 '+site);
    if(cover!=='自由') targets[0][1]=cover;
    const supply=g.supplies.find(r=>r[0]===site);
    const spent=(opening||1)*cost;
    const next=Math.max(build?cost:0,upgrade?PIERCE_COST:0);
    const minimum=next?Math.max(1,spent+next-t.funds):1;
    const choice=build&&upgrade;
    const value=amount||(choice?minimum:Math.max(minimum,supply?.[1]||0));
    if(next) need(spent<=t.funds,'起始资金不足以先建塔再取补给');
    if(choice) need(t.funds-spent<Math.min(cost,PIERCE_COST)&&t.funds-spent+value<cost+PIERCE_COST,
      '指定金额无法形成取回补给后再建或升级的选择');
    need(value>=minimum&&money(value),'指定补给不足以支付要求的后续购买，请保留原报价并列出缺口');
    if(supply) supply[1]=value;
    else g.supplies.push([site,value]);
  }
  for(const [i,unit] of units.entries()) {
    if(unit==='自由') continue;
    const index=unit==='混编'?0:t.army.findIndex(a=>a[2]===unit)+1;
    need(index||unit==='混编','第 '+(i+1)+' 波缺少 '+unit+'，请将这种战法列入 army');
    t.sorties[i][1]=index;
  }
  return out;
}
