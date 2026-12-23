// The camp has no second purse, storage or building registry. Validate a whole
// batch before trading with the bag. Shifts are earned in play, never by idling.
export function checkCamp(line,items) {
  const p=line.camp;
  if(!p)return [];
  const bad=[], ids=new Set((line.builds || []).map(b=>b.id)), known=new Set(items.map(d=>d.id));
  const positive=n=>Number.isSafeInteger(n)&&n>0;
  const goods=a=>Array.isArray(a) && a.every(row=>Array.isArray(row) && known.has(row[0]) && positive(row[1])) &&
    new Set(a.map(row=>row[0])).size===a.length;
  if(!positive(p.shifts)||!positive(p.radius)||!line.free)bad.push('营建需要工班、范围和自由摆放');
  if(!Array.isArray(p.builds) || !p.builds.length)return [...bad,'没有工场图纸'];
  for(const b of p.builds){
    if(ids.has(b.id))bad.push('重名的工场 '+b.id);
    ids.add(b.id);
    if(!Array.isArray(b.recipes) || !b.recipes.length || b.recipes.some(r=>!goods(r?.need)||!goods([r.make])||
      !Number.isSafeInteger(r.fee)||r.fee<0))bad.push(b.name+' 的原料、产品或费用有误');
  }
  if(!Array.isArray(p.market)||!p.market.length || p.market.some(day=>!Array.isArray(day)||!day.length||
    day.some(o=>!o?.name||!goods(o.need)||!o.need.length||!positive(o.gold))))
    bad.push('商队订单要写物品、数量和报酬');
  return bad;
}

export function createIndustry({plan,world,placed,resting,cleared,canBuild,buildable,locate,upgrade}) {
  const {bag,state}=world, day=state.stats.cycle||0;
  const kept=world.kept(), old=kept.industry;
  const ledger=old && typeof old==='object' && !Array.isArray(old) ? old : (kept.industry={});
  if(!Number.isSafeInteger(ledger.traded)||ledger.traded<0)ledger.traded=0;
  if(ledger.day!==day || !Array.isArray(ledger.done) || !Number.isSafeInteger(ledger.used) || ledger.used<0)
    Object.assign(ledger,{day,used:0,done:[]});
  const orders=plan.market[day%plan.market.length];
  const site=id=>placed().find(t=>t.base.id===id);
  const def=id=>plan.builds.find(d=>d.id===id);
  const limit=()=>plan.shifts+cleared()+(ledger.traded>=2?1:0);
  const shortage=need=>need.find(([id,n])=>bag.count(id)<n);
  function quote(id,index){
    const b=site(id), recipe=def(id)?.recipes[index];
    if(!recipe || !b)return {why:'请先建造'};
    const {need,fee,make}=recipe;
    const out=[make[0],make[1]+b.lv];
    const changes=need.map(([item,n])=>[item,-n]);
    const why=!resting()?'战斗中':ledger.used>=limit()?'工班用完':fee>state.wallet.gold?'金币不足':
      shortage(need)?'缺原料':!bag.fits([...changes,out])?'背包已满':null;
    return {why,need,fee,out};
  }
  function order(index) {
    const o=orders[index];
    if(!o)return {why:'没有订单'};
    return {...o,why:ledger.done.includes(index)?'已交货':!resting()?'战斗中':shortage(o.need)?'缺货':null};
  }
  return {
    get open(){return resting();},
    radius:plan.radius,
    get canBuild(){return canBuild();},
    get sites(){return plan.builds.map(b=>({b,t:site(b.id),why:buildable(b)}));},
    get stock(){return {day:day+1,traded:ledger.traded,shifts:limit()-ledger.used,gold:state.wallet.gold};},
    get orders(){return orders.map((_,i)=>order(i));},
    bag,quote,locate,upgrade,
    work(id,index){
      const {why,need,fee,out}=quote(id,index);
      if(why)return why;
      for(const row of need)bag.take(...row);
      state.wallet.gold-=fee;
      ledger.used++;
      bag.give(...out,{by:id});
      if(fee)world.emit('spent',{gold:fee,on:id,use:'work'});
    },
    ship(index){
      const {why,need,gold}=order(index);
      if(why)return why;
      for(const row of need)bag.take(...row);
      ledger.done.push(index);ledger.traded++;
      state.wallet.gold+=gold;
      world.emit('earned',{gold,by:'market'});
    },
  };
}
