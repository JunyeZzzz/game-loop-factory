// Squads belong to a single wave and entrance. Steering still goes through
// the crowd, and the front rank cannot drag a stunned follower through cover.
import {edgeDistance,footOf} from './place.js';
import {activeFoe as up, activeActor} from './react.js';
const dist=(p,q)=>Math.hypot(p[0]-q[0],p[2]-q[2]);
const facing=(p,q)=>Math.atan2(q[0]-p[0],q[2]-p[2]);
const gap=(p,t)=>t.def.span ? edgeDistance(p,t.at,t.def.span,t.yaw) : dist(p,t.at)-footOf(t.def);

export function createSiege({cfg,walkers,level,combat,guard,put,events,hurt}) {
  const groups=new Map(),members=new Map(),pending=[];
  const byId=new Map(level.foes.map(e=>[e.id,e]));
  for(const f of walkers) {
    const e=byId.get(f.id), key=[e.wave,e.lane,e.from].join('/');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(f);
  }
  for(const group of groups.values()) {
    const captain=group.find(f=>f.def.boss) || group.find(f=>f.def.rank==='captain') || group[0];
    const front=group.find(f=>f.def.rank==='shield') || captain;
    const rest=group.filter(f=>f!==front && !f.def.bursts);
    for(const [i,f] of [front,...rest].entries()) {
      f.squadRole=f.def.rank || (i===0?'captain':i===rest.length?'archer':i%2?'breach':'flank');
      f.squadLead=captain.id;
      f.siegeDraw=0;
      members.set(f,{captain,front,index:i,cool:0,group,call:0});
    }
  }
  function march(f,go,speed) {
    const unit=members.get(f);
    if(!unit || !unit.index || !up(unit.front))return;
    const leader=unit.front, p=f.ch.feet, q=leader.ch.feet;
    if(dist(q,guard.at)<12 || dist(q,p)>12 || dist(p,guard.at)<11)return;
    const mark=leader.lane.path[leader.li];
    const end=mark?[mark[0],q[1],mark[1]]:guard.at;
    const yaw=facing(q,end), x=Math.sin(yaw), z=Math.cos(yaw);
    const rank=Math.ceil(unit.index/2), wing=f.squadRole==='captain'?0:(unit.index%2?1:-1)*(1+.28*rank);
    const back=rank*1.72+(f.squadRole==='archer'?1.6:0);
    const goal=[q[0]-x*back+z*wing,q[1],q[2]-z*back-x*wing];
    // Stay on the current leg when the column disbands at a bend.
    f.li=Math.max(f.li,leader.li);
    const d=dist(p,goal);
    if(d<.52)return {move:[0,0],face:yaw};
    return go([goal[0]-p[0],goal[2]-p[2]],{speedCap:Math.min(speed,leader.def.speed*boost(leader)*(d<1.4?.69:d>3?1.3:1))});
  }

  const fit=f=>up(f) && !f.asleep && !f.dazed && !f.freeze &&
    !['stagger','parried','yanked'].includes(f.act?.kind);
  // Morale is local to the standard. Check the source every tick: a
  // broken formation loses the benefit even during a running pulse.
  function boost(f) {
    const lead=members.get(f)?.captain, r=cfg.rally;
    return r && lead && fit(lead) && lead.callUntil>combat.time &&
      dist(f.ch.feet,lead.ch.feet)<r.radius ? r.speed : 1;
  }
  function rally(f,u) {
    if(!cfg.rally || !f.def.rank || f!==u.captain || f.squadRole!=='captain' || combat.time<u.call || !fit(f))return;
    const to=u.group.filter(g=>g!==f && up(g) && dist(f.ch.feet,g.ch.feet)<cfg.rally.radius);
    if(!to.length)return;
    u.call=combat.time+cfg.rally.every;
    f.callUntil=combat.time+cfg.rally.secs;
    events.push({type:'rally',by:f.id,to:to.map(g=>g.id),at:[...f.ch.feet]});
  }

  // Commit to a straight line after showing the lance. Use the ordinary
  // driven controller (terrain, crates, walls), never a position jump.
  function charge(f,u,dt) {
    const c=cfg.charge, p=f.ch.feet;
    if(!c || f.squadRole!=='rider')return;
    if(!fit(f) || f.slowT>0) { f.charge=null; return; }
    if(!f.charge && combat.time>=u.cool) {
      const next=f.lane.path[f.li];
      const goal=next && f.li ? [next[0],p[1],next[1]] : guard.at;
      const aim=[combat.hero,...combat.allies].find(t=>activeActor(t) && dist(p,t.ch.feet)<c.range &&
        combat.clearLine(f,t));
      const q=aim ? aim.ch.feet : goal;
      const d=dist(p,q);
      if(d>5 && d<c.range && dist(p,guard.at)<c.range+9) {
        f.charge={yaw:facing(p,q),t:-c.windup,left:Math.min(c.range,d+1),last:[...p]};
        u.cool=combat.time+c.every;
        events.push({type:'lower-lance',by:f.id,at:[...p],yaw:f.charge.yaw});
      }
    }
    const a=f.charge;
    if(!a)return;
    const stop=()=>{f.charge=null;return {move:[0,0],drive:{vel:[0,0],yaw:a.yaw}};};
    a.t+=dt;
    if(a.t<=0)return {move:[0,0],drive:{vel:[0,0],yaw:a.yaw}};
    const x=Math.sin(a.yaw),z=Math.cos(a.yaw), v=c.speed;
    const advance=(p[0]-a.last[0])*x+(p[2]-a.last[2])*z;
    a.left-=advance;
    a.last=[...p];
    for(const t of [combat.hero,...combat.allies]) {
      if(!activeActor(t) || dist(p,t.ch.feet)>1.05+t.ch.T.radius || Math.abs(t.ch.feet[1]-p[1])>1.45)continue;
      if((t.ch.feet[0]-p[0])*x+(t.ch.feet[2]-p[2])*z<0 || !combat.clearLine(f,t))continue;
      const res=combat.strike(t.id,{dmg:c.damage,knock:8,poise:4},p,f.id);
      events.push({type:'charge-hit',by:f.id,to:t.id,res,at:[...p]});
      return stop();
    }
    if(a.left<=0 || a.t>c.range/v+.24 || a.t>.09 && advance<dt*v*.18)return stop();
    return {move:[x,z],drive:{vel:[x*v,z*v],yaw:a.yaw}};
  }

  function shoot(f,t,actor,u,gun) {
    const p=f.ch.feet, y=p[1]+f.ch.T.height*.85;
    const def=t.def || t;
    const point=actor ? null : [t.at[0],t.at[1]+(def.solid || 1)*.55,t.at[2]];
    const origin=[p[0],y,p[2]];
    const arrow=combat.launch({from:f,origin,point,target:actor?t:null,
      spec:{bolt:true,dmg:gun.hit || 2,poise:1,knock:2,speed:gun.speed || 18,grav:19},
      accepts:v=>v.side==='hero' || v.side==='ally'});
    // The first struck collider owns the hit. A wall can take the shot
    // instead of the aimed tower. A shot that sails over it does no damage.
    arrow.onSolid=shape=>{
      const hit=shape?.id==='guard'?guard:put().find(b=>b.collider && b.id===shape?.id);
      if(hit){
        pending.push({f,t:hit,id:arrow.id,at:arrow.pos,damage:gun.damage});
        u.blocked=0;
      }else if(u.target===t){
        // A rock, slope or building caught the bolt. Change angle and close
        // the range instead of firing from the same blocked position forever.
        u.blocked=(u.blocked || 0)+1;
        u.relocate=combat.time+Math.min(2.6,1+.55*u.blocked);
      }
    };
    events.push({type:'salvo',by:f.id,to:t===guard?'guard':t.id,projectile:arrow.id,at:origin});
  }
  function act(f,dt,go,speed,heroDist) {
    const u=members.get(f);
    if(!u || f.def.bursts)return;
    rally(f,u);
    const rush=charge(f,u,dt);
    if(rush)return rush;
    const p=f.ch.feet, camp=dist(p,guard.at);
    const heavy=f.squadRole==='battery', gun=heavy ? cfg.battery : f.squadRole==='archer' ? cfg : null;
    // An engaged crew cannot fire through an attacker standing on the axle.
    if(heavy && heroDist<3.5 && combat.hero.hp>0){f.siegeDraw=0;return;}
    if(heroDist<2.7 && combat.hero.hp>0 && !gun)return;
    if(f.def.rank && f.def.attacks?.length && f.def.cooldown && (!gun || heavy)) {
      const blocker=combat.allies.find(t=>activeActor(t) &&
        dist(p,t.ch.feet)<f.def.attacks[0].reach*.91+t.ch.T.radius && combat.clearLine(f,t));
      if(blocker){f.siegeDraw=0;return {engage:blocker};}
    }
    let t=null, best=Infinity;
    for(const b of put()){
      if(!b.collider || b.manned===false && gap(p,b)>2)continue;
      const d=gap(p,b);
      if(d>(gun?gun.range+1:f.squadRole==='breach'?8:5.5))continue;
      if(!gun && (f.def.flies || f.squadRole==='flank' || f.def.boss) && d>1)continue;
      const cost=d-(b.def.span && !gun?2:0)-(gun && b.def.shoots?3:0)-(u.target===b?1.5:0);
      if(cost<best){best=cost;t=b;}
    }
    if(gun) {
      const hero=combat.hero;
      const close=combat.allies?.find(a=>activeActor(a) && dist(p,a.ch.feet)<(heavy?6:gun.range*.72) && combat.clearLine(f,a));
      if(hero.hp>0 && (heroDist<5 || (!t && heroDist<gun.range && (!heavy || camp>gun.range))))t=hero;
      else if(close && (!t || dist(p,close.ch.feet)<4))t=close;
      else if(!t && camp<gun.range)t=guard;
      const at=t?.ch?.feet || t?.at;
      if(t && dist(p,at)<=gun.range) {
        const yaw=facing(p,at);
        if(u.target!==t){f.siegeDraw=0;u.target=t;u.blocked=u.relocate=0;}
        if(combat.time<u.relocate && dist(p,at)>2.4){
          const side=u.blocked%2?3:-3;
          return go([Math.sin(yaw)*4+Math.cos(yaw)*side,Math.cos(yaw)*4-Math.sin(yaw)*side],{speedCap:speed});
        }
        if(combat.time>=u.cool) {
          const draw=gun.draw || .64;
          f.siegeDraw+=dt/draw;
          if(f.siegeDraw>=1) {
            shoot(f,t,!!t.ch,u,gun);f.siegeDraw=0;
            u.cool=combat.time+gun.interval-draw;
          }
        }
        if(t===hero && heroDist<4 && f.siegeDraw===0)
          return go([-Math.sin(yaw)*3,-Math.cos(yaw)*3],{face:yaw,speedCap:speed*.68});
        return {move:[0,0],face:yaw};
      }
      f.siegeDraw=0;u.target=null;
    }else if(t) {
      u.target=t;
      if(gap(p,t)<f.ch.T.radius+.78 && Math.abs(p[1]-t.at[1])<1.65){
        const ray=[p[0],p[1]+.7,p[2]],delta=t.at.map((x,i)=>x+(i===1?t.def.solid*.5:0)-ray[i]);
        const len=Math.hypot(...delta);
        const wall=combat.phys.ray(ray,delta.map(x=>x/(len||1)),len,f.ch.collider);
        if(!wall || wall.tag==='fort' && wall.id===t.id)
          return {move:[0,0],face:facing(p,t.at),gnaw:t};
      }
      if(!u.since || u.last!==t){u.since=combat.time;u.last=t;}
      if(combat.time-u.since<4)
        return go([t.at[0]-p[0],t.at[2]-p[2]],{speedCap:speed});
    }
    // Break from the column toward a shoulder of the camp. Once committed
    // do not walk back out to a missed lane waypoint or orbit a moving hero.
    if(f.squadRole==='flank' && camp<12 && heroDist>3.5) {
      if(!u.wing){
        const a=facing(guard.at,p)+(u.index%4===2?.81:-.81);
        u.wing=[guard.at[0]+5.6*Math.sin(a),p[1],guard.at[2]+5.6*Math.cos(a)];
        u.turn=combat.time+2.1;
        f.li=f.lane.path.length;
      }
      if(dist(p,u.wing)<1.2 || camp<4.8)u.turn=0;
      if(combat.time<u.turn)return go([u.wing[0]-p[0],u.wing[2]-p[2]],{speedCap:speed});
    }
    if(heroDist>5)return march(f,go,speed);
  }
  function step(){
    for(const [f] of members){
      f.inspired=boost(f)>1;
      if(f.charge && (!fit(f) || f.slowT>0))f.charge=null;
    }
    for(const {f,t,id,at,damage} of pending) {
      if(t.hp<=0 || t!==guard && !t.collider)continue;
      hurt(t,damage*(f.dmgMul || 1),f);
      events.push({type:'siege-hit',by:f.id,to:t===guard?'guard':t.id,projectile:id,at});
    }
    pending.length=0;
  }
  return {act,step,boost};
}
