// An outing is optional, has a physical entrance and one reward. Its
// checkpoints belong to this morning, just like a restocking chest.
export function outingsToday(level) {
  return (level.waves?.watch?.outings || []).map(({days,...area}) =>
    ({ ...area, ...days[level.cycle % days.length] }));
}

export function createOutings({ level, hero, combat, world, events, waiting, home }) {
  const at = ([x,z]) => [x,level.groundAt(x,z),z];
  const distance = p => Math.hypot(p[0]-hero.feet[0],p[2]-hero.feet[2]);
  // Resuming a game begun before the starter kit was introduced must not
  // lock the mine. Respect the bag's capacity and never duplicate a weapon.
  const gear = level.waves.watch.sidearm;
  if (gear && world.items.has(gear) && !world.bag.count(gear) && world.state.equip.weapon!==gear
      && !world.kept().ground?.some(p=>p.item===gear)) world.bag.give(gear,1,{quiet:true});
  const saved = world.kept().outings ||= {};
  const announce = text => events.push({ type:'discovery', text });
  const areas = outingsToday(level).map(a => {
    const record = saved[a.id];
    const state = record?.cycle === level.cycle ? record :
      (saved[a.id] = { cycle:level.cycle, step:0, taken:false });
    const steps = a.steps.map(at), hide = at(a.hide);
    const sentry = combat.foes.find(f=>f.id===a.enemy);
    if (sentry?.dormant) sentry.home = at(a.guard);
    const stash = { id:a.id, at:hide, name:a.secret, kind:'stash', area:a, state };
    const ready = () => state.step === steps.length && (!sentry || state.defeated);
    const focus = () => ready() ? hide : steps[state.step] || sentry.ch.feet;
    const action = () => ready() ? '取'+a.secret+'的'+world.bag.def(a.item).name :
      a.kind==='ore' ? (combat.hero.wpn.combo[0].shot?.bolt ? (combat.hero.act?.kind==='aim' ? '对准金芯 · 再按放箭' : '按攻击举弩 · 瞄准金芯') : '切手弩 · 射金色晶芯') :
      a.kind==='bloom' ? '在亮花上起跳或落地' :
      state.step < steps.length ? '沿金色足迹走' : '锁定弓手 · 横移避箭';
    const completeStep = () => {
      state.step++;
      if (ready()) announce('发现'+a.secret+' · 靠近领取'+a.reward);
      else if (state.step===steps.length) announce('盗猎弓手正在瞄准 · 横移或翻滚避箭');
      else announce(a.kind==='bloom' ? '花粉飞向了下一朵' : a.kind==='ore' ? '晶壳碎裂 · 再射另一处金芯' : '足迹通向林间暗哨');
    };
    const cores = a.kind==='ore' ? steps.map((p,i) => {
      const core = { id:a.id+i, at:[p[0],p[1]+.5,p[2]], radius:.71, height:1.48, active:false,
        aim:true, hit:ar=>{
          if (!core.active || !waiting() || ar.from !== combat.hero || !ar.spec.bolt) return;
          core.active=false;
          completeStep();
        } };
      combat.projectileTargets.add(core);
      return core;
    }) : [];
    const sign = (id,model,p,yaw=0) => ({ id:a.id+'-'+id, type:'fieldSign', model, at:p, yaw });
    const to = (p,q) => Math.atan2(q[0]-p[0],q[2]-p[2]);
    const markers = steps.map((p,i) => sign(i,a.kind,p,to(p,steps[i+1]||hide)));
    const den = sign('den',a.kind+'-den',hide,to(hide,steps.at(-1)));
    const prize = sign('prize',a.kind+'-prize',hide);
    return { a,state,steps,hide,markers,prize,den,sentry,stash,cores,ready,focus,action,completeStep };
  });
  let landed = hero.grounded, launch = null, high = -Infinity, receipt = null, active = false;
  const open = r => active && !r.state.taken;
  const visible = r => open(r) && r.ready();
  function step() {
    active = waiting();
    if (landed && !hero.grounded && hero.vel[1]>0) launch = [...hero.feet];
    if (!hero.grounded) high = Math.max(high,hero.feet[1]);
    const jump = !landed && hero.grounded && high - hero.feet[1] > .34;
    landed = hero.grounded;
    if (landed) high = -Infinity;
    for (const r of areas) {
      const { state,steps,cores,sentry,a } = r;
      for (let i=0;i<cores.length;i++) cores[i].active = open(r) && i===state.step;
      if (!open(r) || r.ready()) continue;
      if (state.step<steps.length) {
        const p = steps[state.step];
        if (Math.abs(hero.feet[1]-p[1])>1.1) continue;
        const fromFlower = launch && Math.hypot(p[0]-launch[0],p[2]-launch[2])<1.75;
        if (a.kind==='bloom' && jump && (fromFlower || distance(p)<1.75)) r.completeStep();
        if (a.kind==='tracks' && distance(p)<2.65) r.completeStep();
      }
      if (sentry && state.step===steps.length) {
        if (sentry.dormant && distance(r.hide)<15) combat.wake(a.id);
        if (!sentry.dormant && sentry.hp<=0) {
          state.defeated=true;
          announce('暗哨安全了 · 到棚下取林卫雇佣令');
        }
      }
    }
    if (landed) launch=null;
  }
  return {
    step,
    nearby:() => active ? areas.filter(visible).map(r=>r.stash) : [],
    status:() => areas.map(r=>({ id:r.a.id, taken:r.state.taken, ready:!!r.ready(),
      at:r.focus(), text:r.action(), progress:r.state.step })),
    guide() {
      const r=areas.find(r=>open(r) && distance(r.focus())<9);
      return r && {text:r.action(),at:r.focus()};
    },
    take(n) {
      if (n.state.taken || !waiting()) return;
      const {item,count,reward} = n.area;
      if(!world.bag.give(item,count,{ id:n.id })) {
        announce('背包已满 · 整理后再取，收获留在原处');
        return;
      }
      n.state.taken=true;
      receipt={ title:n.name+' · 已收入背包',about:reward+'。次日这里会有新的线索。',
        options:[{ name:'带收获回营', text:'跟随伙伴同行 · 回营后手动开战' }], skip:'留在这里' };
      events.push({type:'chest',id:n.id,text:reward});
    },
    choice:()=>receipt,
    cancel(){ receipt=null; },
    choose(i) {
      if (!receipt) return false;
      receipt=null;
      if (i===0 && waiting()) home();
      return true;
    },
    shapes() {
      const out=[];
      for (const r of areas) {
        if (distance(r.hide)>30) continue;
        out.push(r.den);
        if (!open(r)) continue;
        if (r.ready()) out.push(r.prize);
        else if (r.state.step<r.steps.length) out.push(r.markers[r.state.step]);
      }
      return out;
    },
  };
}
