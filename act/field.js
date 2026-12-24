// Carryable cover on outdoor ground. Shares the controller's push contact,
// collision queries, route veto, F arbitration and fixed step with other play.
import { MECH, pushedBy } from './mechs.js';
import { createShop } from './shop.js';
import { elements, createSurfaces } from './surfaces.js';

const dist=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const ahead=(a,yaw,d)=>[a[0]+d*Math.sin(yaw),a[1],a[2]+d*Math.cos(yaw)];
const keys=Object.keys(elements);

export function checkField(cfg,items=[],pieces=[]) {
  if(cfg.scrolls){
    const ids=Object.values(cfg.scrolls);
    if(ids.length!==keys.length || new Set(ids).size!==keys.length ||
       keys.some(k=>!items.some(it=>it.id===cfg.scrolls[k] && it.kind==='material' && it.value>0)))
      throw Error('每种手动元素需配置不同的可购买卷轴');
    const stock=pieces.find(p=>p.kind==='person' && p.id===cfg.vendor)?.shop?.stock;
    if(cfg.vendor && ids.some(id=>!stock?.some(o=>o.item===id && (o.n ?? 1)>0)))
      throw Error('卷轴补给商人需要出售配置的全部卷轴');
  }
  const ids=new Set();
  if(!Array.isArray(cfg.cargo) || cfg.cargo.length>32)throw Error('搬运物要用清单，最多 32 件');
  for(const m of cfg.cargo) {
    if(!m?.id || ids.has(m.id) || !m.name || !Array.isArray(m.at) || m.at.length!==2 ||
      !m.at.every(Number.isFinite) || (m.stone ? m.fill!=null : !['water','oil'].includes(m.fill)))
      throw Error('搬运物需要唯一编号、名称、地面坐标和材质（石块、水箱、油箱）');
    ids.add(m.id);
  }
  for(const n of [cfg.range,cfg.cooldown]) if(n!=null && !(Number.isFinite(n) && n>0))
    throw Error('元素距离与冷却时间要大于零');
}

export function createField({phys,level,hero,combat,react,world}) {
  const cfg=level.field, nav=combat?.nav;
  const events=[], cargo=cfg.cargo.map(m=>({
    ...m, key:'cargo:'+m.id, half:m.stone?[.63,.60,.63]:[.53,.56,.53],
    home:[m.at[0],level.groundAt(...m.at) ?? 0,m.at[1]], pushT:0, settle:0
  }));
  // One inventory, one price, one stock ledger. A field order uses the
  // actual merchant's shop. Standalone practices can supply a local shop.
  const scrolls=cfg.scrolls;
  let shop=scrolls && !cfg.vendor ? createShop({world,person:{
    id:'field-supplies',name:'卷轴补给',shop:{stock:Object.values(scrolls).map(item=>({item,n:20}))}
  }}) : null;
  const count=k=>world.bag.count(scrolls[k]);
  let line, pets, tracked=null, held=null, choice=null, armed=null, pending=null, cooldown=0, initial=true;
  // Ending a watch releases targeting, never cargo or an unspent scroll.
  const cancel=()=>{choice=null;armed=null;pending=null;};
  if (level.waves?.watch?.regroup) world.on('held', cancel);
  function tell(text,at,props){
    if(props?.kind) {
      const first=events.find(e=>e.kind===props.kind);
      if(first){
        // Equal notices may coalesce. Each physical reaction still has a site.
        if(props.patches)first.patches.push(...props.patches);
        return;
      }
    }
    events.push({type:'field',text,at,...props});
  }
  const ground=([x,y,z])=>{
    const h=level.groundAt(x,z);
    if(h!=null)return [x,h,z];
    const hit=phys.ray([x,y+.65,z],[0,-1,0],1.4);
    return hit && (hit.tag==='ground'||hit.tag==='solid') ? hit.point : null;
  };
  function available(m,at,from) {
    if(!at || phys.waterAt(at)!=null || (from && Math.abs(at[1]-from[1])>.45))return false;
    const [w,h,d]=m.half;
    for(const i of [-1,1])for(const j of [-1,1]){
      const y=level.groundAt(at[0]+i*w,at[2]+j*d);
      if(y!=null && Math.abs(y-at[1])>.32)return false;
    }
    if(from && dist(from,at)>.5){
      const a=[from[0],from[1]+.65,from[2]],b=[at[0]-from[0],at[1]-from[1],at[2]-from[2]];
      const n=Math.hypot(...b);
      if(phys.ray(a,b.map(v=>v/n),n,m.collider))return false;
    }
    if(cargo.some(o=>o!==m && o.collider && Math.abs(o.pos[0]-at[0])<w+o.half[0] &&
      Math.abs(o.pos[2]-at[2])<d+o.half[2] && Math.abs(o.pos[1]-at[1])<1.2))return false;
    return !phys.overlaps([at[0],at[1]+.08,at[2]],[w,h-.04,d],0,m.collider)
      .some(o=>o.tag!=='ground' && o.id!==m.key);
  }
  function block(m,at) {
    nav?.block(m.key,at,m.half[0],{half:[m.half[0],1.5,m.half[2]],yaw:0});
  }
  function clear(m) {
    nav?.unblock(m.key);
    if(m.collider) phys.removeSolid(m.collider);
    m.collider=null;m.pushT=m.settle=0;
  }
  function put(m,at,authored=false) {
    block(m,at);
    if(!authored && line?.routeIssue()) { nav?.unblock(m.key);return false; }
    m.pos=at;
    m.collider=phys.addBox({tag:'cargo',id:m.key,flyOver:m.half[1]*2},at,m.half);
    return true;
  }
  function restore(m) {
    // Avoid a fort built on yesterday's supply point or the hero's respawn.
    for(const d of [0,1.8,3.6,5.4])for(let i=0;i<8;i++){
      const at=ground(ahead(m.home,i*Math.PI/4,d));
      if(available(m,at)) {put(m,at,true);return;}
      if(!d)break;
    }
  }
  function nearest() {
    let best=null, reach=2.1;
    for(const m of cargo) if(m.collider && Math.abs(m.pos[1]-hero.feet[1])<1.45){
      const d=dist(hero.feet,m.pos);
      if(d>=reach)continue;
      const v=[m.pos[0]-hero.feet[0],0,m.pos[2]-hero.feet[2]];
      if(d>.01 && phys.ray([hero.feet[0],hero.feet[1]+.74,hero.feet[2]],v.map(n=>n/d),d,m.collider))continue;
      best=m;reach=d;
    }
    return best;
  }
  function push(m,dt) {
    const ax=!held && !armed && pushedBy(m,hero);
    if(!ax){
      m.pushT=0;
      if(m.settle>0 && (m.settle-=dt)<=0) {
        block(m,m.pos);
        if(line?.routeIssue()){
          clear(m);restore(m);
          tell('需要留一条通路，已归还原处',m.home);
        }
      }
      return;
    }
    hero.pushing=m.id;
    if((m.pushT+=dt)<MECH.pushDelay)return;
    const d=MECH.pushSpeed*dt*(m.stone?.78:1.35);
    const at=ground([m.pos[0]+ax[0]*d,m.pos[1],m.pos[2]+ax[2]*d]);
    if(!available(m,at,m.pos))return;
    // Don't regenerate navigation tiles for every centimetre of travel.
    if(!(m.settle>0))nav?.unblock(m.key);
    hero.pushAxis=ax;
    m.pos=at;m.settle=.18;
    phys.placeBox(m.collider,at,m.half);
  }
  function release(at,r) {
    for(const m of cargo) if(m.collider && m.fill && Math.abs(m.pos[1]-at[1])<1.5 && dist(m.pos,at)<=r+.47) {
      clear(m);
      surfaces.apply(m.fill,m.pos,2.65);
    }
  }
  const surfaces=createSurfaces({combat,react,release,tell,
    bind:(f,p)=>events.push({type:'frozen',by:p.id,to:f.id,at:[...f.ch.feet]})});
  function landing() {
    const at=ground(ahead(hero.feet,hero.yaw,1.55));
    const ok=hero.grounded && available(held,at,hero.feet);
    return {at:at || hero.feet,ok,r:held.half[0]*1.25,word:ok?'放下'+held.name:'移到平坦空地'};
  }
  function track(m){
    tracked=m===tracked ? null : m;
  }
  function supplies(){
    const found=new Map();
    for(const m of cargo) if(m.collider){
      const d=dist(hero.feet,m.pos), mark=m.fill || 'stone';
      if(d>45 || (found.get(mark)?.d ?? Infinity)<=d)continue;
      found.set(mark,{cargo:m.id,mark,d,name:m.name,text:(tracked===m?'取消标记':Math.ceil(d)+' 米')});
    }
    return [...found.values()];
  }
  function liftOrDrop(){
    if(!held){
      const m=nearest();
      if(!m)return;
      if(!hero.grounded || combat?.hero.act)return tell('站稳再搬',m.pos);
      clear(m);tracked=null;held=m;hero.carrySpeed=m.stone?2.35:3.85;
      tell(m.name+' · 转身选落点，绿色可放',m.pos);
    } else {
      const drop=landing();
      if(!drop.ok)return tell(drop.word,hero.feet);
      if(!put(held,drop.at))return tell('会堵死道路，换个位置',drop.at);
      tell('放下'+held.name,drop.at);
      hero.carrySpeed=null;held=null;
    }
  }
  function aim(at) {
    if(!armed || !at || !at.every(Number.isFinite))return null;
    const p=ground(at);
    const ok=!!p && dist(hero.feet,p)<=(cfg.range ?? 16) && Math.abs(hero.feet[1]-p[1])<6 && phys.waterAt(p)==null;
    return {at:p || at,ok,element:armed,r:armed==='water'?2.3:1.8,color:elements[armed].color,
      word:ok?elements[armed].name:'靠近目标，选择干燥陆地'};
  }
  function facing(yaw) {
    // Prefer the visible material along the facing direction over bare dirt.
    let at=ahead(hero.feet,yaw,4), best=Infinity;
    for(const p of [...surfaces.pools,...cargo.filter(m=>m.collider && m.fill).map(m=>({at:m.pos}))]){
      const d=dist(hero.feet,p.at);
      if(d>9 || d<.05)continue;
      const off=dist(ahead(hero.feet,yaw,d),p.at);
      if(off<1.65 && off+d*.09<best){at=p.at;best=off+d*.09;}
    }
    return aim(at);
  }
  const deliveries=[];
  function applyScroll(key,at,r){
    if(key==='fire')release(at,r);
    surfaces.apply(key,at,r);
  }
  // A delivered scroll uses the same ground, inventory and reactions as
  // hand casting. Resolve in the field tick so notices survive this frame.
  function deliverScroll(item,impact){
    const key=keys.find(k=>scrolls?.[k]===item), at=ground(impact);
    if(!key || !at || phys.waterAt(at)!=null || !world.bag.take(item))return false;
    world.emit('used',{item});
    deliveries.push({key,at});
    return true;
  }
  function cast(at){
    const t=aim(at);
    if(!t?.ok)return tell(t?.word || '请选择落点',hero.feet);
    const key=armed;
    // Aiming never reserves a slot. Recheck at the physical point of use.
    armed=null;
    if(!scrolls?.[key] || !world.bag.take(scrolls[key]))return tell('卷轴不足，请先购买',hero.feet);
    world.emit('used',{item:scrolls[key]});
    cooldown=cfg.cooldown ?? 3;
    applyScroll(key,t.at,t.r);
  }
  function palette(top,notice=''){
    const wallet=world.state.wallet.gold;
    const cards=scrolls ? keys.map(k=>{
      const id=scrolls[k], n=count(k), reason=shop?.whyNotBuy(id);
      return {...elements[k],mark:k,spell:k,n,price:shop?.buyPrice(id),disabled:!n || cooldown>0,
        bulk:!!shop && !shop.whyNotBuy(id,5),
        unavailable:!shop?'暂无补给':reason && (wallet<shop.buyPrice(id)?'金币不足':reason)};
    }) : [];
    return {elemental:true,top,title:scrolls?'元素卷轴　'+wallet+' 金':'沿途物资',
      about:notice || (cooldown>0?'正在恢复，仍可购买卷轴':scrolls?(top?'选卷轴后点地面 · '+(cfg.range ?? 16)+' 米内':'选卷轴后朝向目标，按互动施放')+' · 每次 1 张':''),
      options:[...cards,...supplies()],skip:'返回'};
  }
  function buy(key,n=1){
    if(!shop || !keys.includes(key))return false;
    const error=shop.buy(scrolls[key],n);
    if(choice)choice=palette(choice.top,error || '已购入'+world.bag.def(scrolls[key]).name+' ×'+n+' · 背包 '+count(key)+' 张');
    return !error;
  }
  return {
    events,buy,deliverScroll,
    // A drill starts with the barricades and active surfaces on this field.
    snapshot:()=>initial?null:structuredClone({cargo:cargo.filter(m=>m.collider).map(m=>[m.id,m.pos]),pools:surfaces.pools.map(({kind,at,r,left,charge,root})=>({kind,at,r,left,charge,root})),cooldown}),
    restoreField(data){
      if(!initial || !data)return;
      initial=false;
      for(const [id,at] of data.cargo)put(cargo.find(m=>m.id===id),[...at],true);
      surfaces.restore(data.pools);
      cooldown=data.cooldown;
    },
    join(mods){
      line=mods.find(m=>m.id==='line');pets=mods.find(m=>m.id==='pets');
      if(cfg.vendor)shop=mods.find(m=>m.id==='people')?.shop(cfg.vendor);
    },
    guide(){
      return tracked?.collider && !held && !armed ? {at:tracked.pos,text:tracked.name+' · 靠近搬运',why:'cargo'} : null;
    },
    targets(){
      return cargo.filter(m=>m.collider).map(m=>({id:m.id,at:m.pos,pickRadius:m.half[0]+.13,
        name:m.name,word:tracked===m?'取消标记':'标记'}));
    },
    point(id){
      const m=cargo.find(m=>m.id===id && m.collider);
      if(!m)return;
      track(m);
      tell(tracked ? m.name+'已标记 · 回到主角，靠近后搬运':'已取消标记',m.pos);
    },
    nearCargo(at,margin) {
      return cargo.some(m=>m.collider && Math.abs(at[1]-m.pos[1])<1.4 &&
        Math.abs(at[0]-m.pos[0])<m.half[0]+margin && Math.abs(at[2]-m.pos[2])<m.half[2]+margin);
    },
    get held(){return held;},get armed(){return armed;},get cooldown(){return cooldown;},
    get priority(){return !!(held || armed);},
    reach(){if(combat?.hero.hp<=0)return Infinity;const m=nearest();return m ? dist(hero.feet,m.pos) : Infinity;},
    act(){return held?'放下':armed?elements[armed].name:'搬'+(nearest()?.name || '起');},
    spot(){
      if(held || armed)return {at:hero.feet,h:2.45};
      const m=nearest();return m && {at:m.pos,h:1.5,name:m.name};
    },
    open(top){
      if(armed){armed=null;return;}
      if(held){if(held.fill)pending={pour:true};return;}
      choice=palette(top);
    },
    choice:()=>choice,
    choose(i){
      const op=choice?.options[i];
      if(!op)return;
      if(op.spell){
        if(cooldown>0)return;
        if(!count(op.spell)){choice=palette(choice.top,'还没有'+elements[op.spell].name+'卷轴，请先购买');return;}
        armed=op.spell;
      }else track(cargo.find(m=>m.id===op.cargo));
      choice=null;
    },
    cancel,
    aim,preview:yaw=>held?landing():armed?facing(yaw):null,
    pointAt(at){if(armed)pending={at};},
    step(dt,it={}) {
      events.length=0;
      for(const {key,at} of deliveries)applyScroll(key,at,key==='water'?2.3:1.8);
      deliveries.length=0;
      if(initial){initial=false;for(const m of cargo)restore(m);}
      if(combat?.events.some(e=>e.type==='respawn' && e.to==='hero')){
        if(held)restore(held);
        held=armed=pending=null;hero.carrySpeed=null;
      }
      cooldown=Math.max(0,cooldown-dt);
      if(pending?.pour && held?.fill){
        const t=landing();
        if(t.ok){
          // Save a full box for a long strip across the lane. A hand cast
          // leaves just one small patch and starts the shared cooldown.
          const side=hero.yaw+Math.PI/2;
          for(const d of [0,-2.2,2.2]){
            const at=ground(ahead(t.at,side,d));
            if(at && Math.abs(at[1]-t.at[1])<.65 && phys.waterAt(at)==null &&
                (!d || !phys.ray([t.at[0],t.at[1]+.42,t.at[2]],[Math.sin(side)*Math.sign(d),0,Math.cos(side)*Math.sign(d)],Math.abs(d))))
              surfaces.apply(held.fill,at,1.65);
          }
          held=null;hero.carrySpeed=null;
        }else tell(t.word,hero.feet);
      } else if(pending?.at && armed)cast(pending.at);
      else if(it.talkPressed){
        if(armed)cast(facing(it.camYaw ?? hero.yaw)?.at);
        else liftOrDrop();
      }
      pending=null;
      for(const m of cargo) if(m.collider)push(m,dt);
      if(tracked && (!tracked.collider || dist(tracked.pos,hero.feet)<1.55))tracked=null;
      for(const e of pets?.events || []) if(e.contact)surfaces.apply(e.contact,e.at,.25,true);
      surfaces.step(dt,line?.placements() || []);
    },
    shapes(){
      const out=[];
      for(const m of cargo) if(m.collider || m===held){
        const at=m===held ? ahead(hero.feet,hero.yaw,.64) : m.pos;
        if(m===held)at[1]+=.67;
        out.push({id:m.key,type:'cargo',at,half:m.half,fill:m.fill,yaw:m===held?hero.yaw:0});
      }
      surfaces.pools.forEach((p,i)=>out.push({root:p.root,id:'pool'+i,type:'surface',sample:level.groundAt,kind:p.kind,at:p.at,r:p.r,
        charge:p.charge,left:p.left,life:p.life}));
      return out;
    },
    readout(){return {held:held?.id ?? null,armed,cooldown,cargo:cargo.filter(m=>m.collider).map(m=>({id:m.id,at:[...m.pos]})),
      pools:surfaces.pools.map(p=>({kind:p.kind,at:[...p.at],r:p.r,charge:p.charge}))};},
    text:()=>'',
    reset(){for(const m of cargo)clear(m);surfaces.clear();initial=true;tracked=held=armed=pending=choice=null;hero.carrySpeed=null;cooldown=0;}
  };
}
