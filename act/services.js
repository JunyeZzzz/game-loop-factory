// Town services belong to an actor. Travel keeps the current world alive, so
// a ticket never resets towers, opened containers, recruits or shop stock.
export function createServices({ people, hero, world, level, combat }) {
  let waves, pets, industry, active, ticket, note = '';
  const pending = [];
  for (const p of people) if (p.ride) {
    const { to, cost, post } = p.ride;
    if(post){
      const t=post.trade;
      if(post.rebate!=null && (!Number.isSafeInteger(post.rebate)||post.rebate<0))throw new Error('驿站车费减免要写非负整数');
      if(!t || ![post.care,t.n,t.amount].every(n=>Number.isSafeInteger(n)&&n>0) ||
        !world.bag.has(t.item) || !world.bag.has(t.for) || t.item===t.for)throw new Error('驿站疗伤或物资交换配置有误');
    }
    if (!Array.isArray(to) || to.length !== 3 || !to.every(Number.isFinite) ||
        !Number.isSafeInteger(cost) || cost < 0) throw new Error(p.name + '的目的地或往返车费有误');
  }
  function travel(at, text, focus) {
    hero.teleport([...at], focus ? Math.atan2(focus[0]-at[0],focus[1]-at[2]) : 0);
    waves?.visit(!!ticket);
    pending.push({ type: 'ride', text });
  }
  function back() {
    if (!ticket) return;
    const to = ticket;
    active = ticket = null;
    travel(to.at, '回到营地 · 返程无需再付费', to.focus);
  }
  const canLeave = () => !waves || waves.canExplore();
  const options = p => {
    const out = [];
    const earned=industry?.stock.traded || 0;
    const fare=p.ride && Math.max(0,p.ride.cost-earned*(p.ride.post?.rebate || 0));
    if (p.ride && !ticket) {
      const r=p.ride;
      out.push({ name: '往返' + r.name + '　' + fare + ' 金', text: !canLeave() ? '请在白天整备时出发'
        : r.returnFocus && world.state.wallet.gold<fare ? '还差 '+(fare-world.state.wallet.gold)+' 金 · 野外补给箱可以找到金币' : r.about,
        run() {
          if (!canLeave()) return '守夜中不能离营';
          if (world.state.wallet.gold < fare) return '还差 ' + (fare - world.state.wallet.gold) + ' 金';
          world.state.wallet.gold -= fare;
          if(fare)world.emit('spent', { gold: fare, on: p.id, use: 'travel' });
          ticket = {at:[...hero.feet],focus:r.returnFocus};
          travel(r.to, r.name + ' · 点「回营」可随时返回');
        } });
    }
    if(p.ride?.post && !ticket){
      const r=p.ride,{care,trade:t}=r.post,h=combat?.hero,bag=world.bag;
      const money=world.state.wallet.gold;
      const hurt=pets?.wounded()||0,injured=h?.hp>0 && h.hp<h.hpMax;
      const who=[injured?'主角':null,hurt?hurt+' 只伙伴':null].filter(Boolean).join('和');
      Object.assign(out[0],{name:'前往'+r.name,price:fare?'往返 '+fare+' 金':'免费往返',symbol:'road',
        text:'招募林卫 · 领养伙伴 · 试穿装备',blocked:money<fare?'差 '+(fare-money)+' 金':null});
      out.push({name:'全队疗伤',price:care+' 金',symbol:'heart',
        text:who?who+'恢复全部生命':'主角与伙伴无需治疗',
        blocked:!who?'已满血':money<care?'差 '+(care-money)+' 金':null,
        run(){
          if(!canLeave() || world.state.wallet.gold<care || !who)return '目前无法疗伤';
          world.state.wallet.gold-=care;
          if(injured)h.hp=h.hpMax;
          pets?.healParty();
          world.emit('spent',{gold:care,on:p.id,use:'care'});
          return who+'已恢复 · 花费 '+care+' 金';
        }});
      const a=bag.def(t.item).name,b=bag.def(t.for).name;
      out.push({name:'补给 · '+b+' ×'+t.amount,symbol:'leaf',price:a+' ×'+t.n,
        blocked:bag.count(t.item)<t.n?a+'不足':!bag.fits([[t.item,-t.n],[t.for,t.amount]])?'背包已满':null,
        text:'喂食或培养伙伴 · 持有 '+b+' ×'+bag.count(t.for),
        run(){
          if(!canLeave() || !bag.fits([[t.item,-t.n],[t.for,t.amount]]) || !bag.take(t.item,t.n))return '无法交换';
          bag.give(t.for,t.amount);
          return '换得 '+b+' ×'+t.amount;
        }});
    }
    if (ticket && p.returnRide) out.push({ name: '回营', text: '已付车费', run: back });
    if (pets) for (const a of p.adopt || []) {
      const kind = level.pets.kinds[a.type];
      const owned = pets.actor(a.id);
      out.push({ name: level.foeKinds[a.type].name + (owned ? ' · 已入队' : '　' + a.cost + ' 金'),
        text: kind.element + '系 · ' + kind.skills[0].name + ' · ' + (a.about || kind.home)
          + (p.displayCompanions && !owned && world.state.wallet.gold<a.cost ? ' · 还差 '+(a.cost-world.state.wallet.gold)+' 金' : ''),
        ...(p.displayCompanions ? {model:'ally:'+a.id} : {}), run: () => pets.adopt(a.id) });
    }
    return out;
  };
  return {
    join(mods) { industry=mods.find(m=>m.id==='line')?.industry; waves = mods.find(m => m.id === 'waves'); pets = mods.find(m => m.id === 'pets'); },
    available(p) { return !p.ride || (!ticket && canLeave()); },
    prompt(p) { return p.ride?.post?'驿站服务':p.ride ? '乘车' : ticket && p.returnRide ? '回营' : pets && p.adopt?.length ? '选伙伴' : ''; },
    open(p) { if (!this.prompt(p)) return false; active = p; note = ''; return true; },
    choice() {
      if (!active) return null;
      if(active.ride?.post){
        const t=active.ride.post.trade;
        return {service:'post',title:active.name,kicker:'整备与旅行',
          balance:world.state.wallet.gold+' 金　'+world.bag.def(t.item).name+' ×'+world.bag.count(t.item),
          about:note || (industry && active.ride.post.rebate ?
            (industry.stock.traded*active.ride.post.rebate>=active.ride.cost?'商队常客 · 往返免车费':
            '营建里交货，每单永久减 '+active.ride.post.rebate+' 金车费'):''),
          options:options(active).map(({run,...o})=>o),skip:'离开'};
      }
      if(active.displayCompanions)return {service:'adopt',title:active.name,kicker:'灵兽屋',
        balance:world.state.wallet.gold+' 金',about:note || '领养后可立即出战，野外同种伙伴仍可收服',
        options:options(active).map(({run,...o})=>o),skip:'离开'};
      return { title: active.name + '　' + world.state.wallet.gold + ' 金', about: note || active.say[0],
        options: options(active).map(({ run, ...option }) => option), skip: '离开' };
    },
    choose(i) {
      if (!active) return;
      const o = options(active)[i];
      if (!o || o.blocked) return;
      note = o.run() || '';
      if (!note) active = null;
    },
    cancel() { active = null; },
    flush(events) { events.push(...pending.splice(0)); },
    extra: () => ticket ? { name: '回营', press: back } : null,
    reset() { active = ticket = null; waves?.visit(false); pending.length = 0; },
  };
}
