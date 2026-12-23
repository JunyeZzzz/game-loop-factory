// Detached view: send the same movement, aim and attack inputs as a player.
// No direct damage, position writes, wave calls, purchases or item use.
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const still=()=>({move:[0,0]});

export function createGuardPilot(cb,mods,guard) {
  const line=mods.find(m=>m.id==='line'),field=mods.find(m=>m.id==='field');
  const hero=cb.hero,ch=hero.ch;
  const anchor=[guard.at[0],0,guard.at[1]];
  let post, foe, route;

  function reset() {
    post=[...ch.feet];foe=route=null;
    cb.lock=null;
    hero.buf.attack=0;hero.holdT=0;
    if(hero.act?.kind==='aim')hero.act=null;
    hero.wasAiming=false;
  }

  // Cache corners between short replans, except when someone moves cover.
  function toward(goal) {
    const p=ch.feet, nav=cb.nav;
    if(!route || route.version!==nav.version || route.until<=cb.time || distance(goal,route.goal)>1) {
      const path=nav.for(ch.T).path(p,goal);
      route={version:nav.version,until:cb.time+.22,goal:[...goal],points:path?.points || []};
    }
    while(route.points.length && distance(p,route.points[0])<.52)route.points.shift();
    const next=route.points[0] || goal;
    const d=distance(p,next);
    return d>.05?[(next[0]-p[0])/d,(next[2]-p[2])/d]:[0,0];
  }

  function step() {
    if(hero.hp<=0 || hero.act?.kind==='down') {
      post=foe=route=null;
      return still();
    }
    const p=ch.feet;
    // A respawn or a ride must not send the hero back across the whole map.
    if(!post || distance(post,p)>32){post=[...p];foe=route=null;}
    if(field?.priority || line.lost)return still();
    let best=Infinity, target=null;
    // The line filters future spawns and hidden enemies. Don't chase scouts
    // outside the perimeter or leave the player's position for a distant wave.
    for(const f of line.threats) {
      const at=f.ch.feet, d=distance(p,at), risk=distance(anchor,at);
      if(f.obscured || d>26 || distance(post,at)>26 || (risk>16 && d>7))continue;
      const score=d+.6*risk-(f===foe?2:0)-(f===line.marked?40:0);
      if(score<best){target=f;best=score;}
    }
    // Outside the line only defend against nearby attackers who have
    // already noticed the hero. Never go hunting or start a capture.
    for(const f of cb.foes) {
      if(!f.aware || f.lane || f.dormant || f.gone || f.asleep || f.obscured || f.unseen>0 ||
         f.pet || f.catch || f.def.critter || f.def.rooted || f.act?.kind==='down' || f.hp<=0)continue;
      const d=distance(p,f.ch.feet), score=d-(f===foe?1:0);
      if(d>8 || distance(post,f.ch.feet)>10 || score>=best || !cb.clearLine(hero,f))continue;
      target=f;best=score;
    }
    if(target!==foe){foe=target;route=null;}
    if(!foe)return distance(p,post)>.85 ? {move:toward(post)} : still();

    const at=foe.ch.feet, d=distance(p,at), yaw=Math.atan2(at[0]-p[0],at[2]-p[2]);
    const gun=hero.wpn.aim, a=hero.act;
    const reach=gun?Math.min(17,gun.range*.85):hero.wpn.reach*.86+foe.ch.T.radius;
    const ready=d<=reach && cb.clearLine(hero,foe);
    const it={move:ready?[0,0]:toward(at),camYaw:yaw,centerYaw:yaw,view:'shoulder'};
    if(gun) {
      const from=[p[0],p[1]+ch.T.height*.6,p[2]];
      it.aim={from,dir:[at[0]-p[0],at[1]+foe.ch.T.height*.5-from[1],at[2]-p[2]]};
    }
    if(ready && hero.freeze<=0 && hero.reloadT<=0 && (!a || (gun && a.kind==='aim' && a.t>=cb.C.aimRaise)))
      it.attack=it.attackPressed=true;
    return it;
  }
  return {reset,step};
}
