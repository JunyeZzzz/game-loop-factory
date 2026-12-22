// Town services belong to an actor. Travel keeps the current world alive, so
// a ticket never resets towers, opened containers, recruits or shop stock.
export function createServices({ people, hero, world, level }) {
  let waves, pets, active, ticket, note = '';
  const pending = [];
  for (const p of people) if (p.ride) {
    const { to, cost } = p.ride;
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
  const canLeave = () => !waves || waves.waitingForCall();
  const options = p => {
    const out = [];
    if (p.ride && !ticket) {
      const r = p.ride;
      out.push({ name: '往返' + r.name + '　' + r.cost + ' 金', text: !canLeave() ? '请在白天整备时出发'
        : r.returnFocus && world.state.wallet.gold<r.cost ? '还差 '+(r.cost-world.state.wallet.gold)+' 金 · 野外补给箱可以找到金币' : r.about,
        run() {
          if (!canLeave()) return '守夜中不能离营';
          if (world.state.wallet.gold < r.cost) return '还差 ' + (r.cost - world.state.wallet.gold) + ' 金';
          world.state.wallet.gold -= r.cost;
          world.emit('spent', { gold: r.cost, on: p.id, use: 'travel' });
          ticket = {at:[...hero.feet],focus:r.returnFocus};
          travel(r.to, r.name + ' · 点「回营」可随时返回');
        } });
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
    join(mods) { waves = mods.find(m => m.id === 'waves'); pets = mods.find(m => m.id === 'pets'); },
    available(p) { return !p.ride || (!ticket && canLeave()); },
    prompt(p) { return p.ride ? '乘车' : ticket && p.returnRide ? '回营' : pets && p.adopt?.length ? '选伙伴' : ''; },
    open(p) { if (!this.prompt(p)) return false; active = p; note = ''; return true; },
    choice() {
      if (!active) return null;
      return { title: active.name + '　' + world.state.wallet.gold + ' 金', about: note || active.say[0],
        options: options(active).map(({ run, ...option }) => option), skip: '离开' };
    },
    choose(i) {
      if (!active) return;
      const o = options(active)[i];
      if (!o) return;
      note = o.run() || '';
      if (!note) active = null;
    },
    cancel() { active = null; },
    flush(events) { events.push(...pending.splice(0)); },
    extra: () => ticket ? { name: '回营', press: back } : null,
    reset() { active = ticket = null; waves?.visit(false); pending.length = 0; },
  };
}
