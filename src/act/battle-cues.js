// Read combat and field facts at simulation frequency. Never ask navigation
// for an imagined route, inspect a future wave, or change a target.
export function observeBattle({cb,mods},emit) {
  const line=mods.find(m=>m.id==='line'), field=mods.find(m=>m.id==='field');
  const pets=mods.find(m=>m.id==='pets');
  const steps=new WeakMap();
  function nearCover(at) {
    if(field?.nearCargo?.(at,2.45))return true;
    for(const b of line.placer?.things.values() || []) {
      if(b.def.way!=='around' || Math.abs(at[1]-b.at[1])>1.6)continue;
      const reach=b.def.span ? Math.max(...b.def.span)/2 : b.def.foot || .65;
      if(Math.hypot(at[0]-b.at[0],at[2]-b.at[2])<reach+2.1)return true;
    }
    return false;
  }
  function walk(f) {
    const p=f.ch.feet;
    let s=steps.get(f);
    if(!s){s={at:p.slice(),left:false};steps.set(f,s);}
    const dx=p[0]-s.at[0],dz=p[2]-s.at[2], d=dx*dx+dz*dz;
    if(d<.57)return;
    // The shoe stays at a measured ground contact. No dotted line across a
    // teleport or an airborne gap, no trail when standing still in a crowd.
    if(d<2.56 && f.ch.grounded && f.act?.kind!=='down' && nearCover(p)) {
      s.left=!s.left;
      emit('track',f.id,p,{yaw:Math.atan2(dx,dz),left:s.left});
    }
    s.at=p.slice();
  }
  return ()=>{
    if(!line?.lost)line?.eachWalker?.(walk);
    for(const e of line?.events || [])if(e.type==='supply'){
      emit('supply',e.by,e.at,{target:e.to,kind:e.kind,source:e.from});
    }else if(e.type==='breach' || e.type==='gnaw'){
      const actor=e.type==='gnaw' ? cb.foes.find(f=>f.id===e.by) : null;
      emit(e.type,e.by,e.at,{target:e.to,r:e.r,actor,site:e.at,yaw:Math.atan2(e.from[0]-e.at[0],e.from[2]-e.at[2])});
    }
    for(const e of pets?.events || [])if(e.type==='skill' && e.cast) {
      const f=cb.foes.find(f=>f.id===e.to);
      if(f?.obscured)continue;
      emit('cast',e.by,e.cast.at,{target:e.to,to:e.cast.to,ally:e.cast.ally});
      if(e.cast.ally && (e.res==='block' || e.res==='armor'))emit('deflect',e.by,e.cast.to,{target:e.to});
    }
    for(const e of field?.events || []) {
      if(e.type==='frozen') {
        const f=cb.foes.find(f=>f.id===e.to);
        if(f && !f.obscured && (!f.lane || line?.seen(f)))
          emit('bind',e.by,e.at,{target:e.to,actor:f});
      }
      if(e.type==='field' && e.patches)for(const p of e.patches)
        emit('react',e.kind,p.at,{kind:e.kind==='thunder'?'thunder':p.kind,via:p.via,r:p.r});
    }
    for(const e of cb.events) {
      if(e.type==='arrowStuck')emit('stop',e.by,e.at,{projectile:e.projectile});
      if(e.type==='arrowHit' && e.by===cb.hero.id && e.result==='block')
        emit('deflect',e.by,e.at,{target:e.to,projectile:e.projectile});
    }
  };
}

// Exact past motion under the same constant acceleration as ballistics.advance.
// Time and distance are both bounded. Never project forward to a chosen victim.
export function flightTail(ar) {
  if(ar.done || ar.stuck>=0 || ar.t<=0 || (!ar.spec.bolt && !ar.spec.grav))return null;
  const [x,y,z]=ar.pos,[dx,dy,dz]=ar.vel,g=ar.spec.grav || 0;
  const seconds=Math.min(ar.t,.15,3.2/Math.max(1,Math.hypot(dx,dy,dz)));
  const back=t=>[x-dx*t,y-dy*t-.5*g*t*t,z-dz*t];
  return [back(seconds),back(seconds*.55),ar.pos];
}
