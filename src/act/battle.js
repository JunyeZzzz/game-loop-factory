// Possession changes who supplies intent. A role, its side, physics body,
// current actions, cooldowns and damage always belong to the original unit.
import {activeFoe} from './react.js';

const formations={
  screen:[2,1,3,7,11,13,6,8,0,4],
  wedge:[2,6,8,10,14,7,12,11,13],
  column:[2,7,12,3,8,13,1,6,11],
};
const priority=['shield','breach','rider','captain','archer','battery'];
const width=5, step=1.95;
function company(soldiers) {
  const team={lane:soldiers[0].lane,heading:0,soldiers};
  team.form=kind=>{
    if(!formations[kind])return;
    const order=[...new Set([...formations[kind],...Array.from({length:Math.max(15,soldiers.length)},(_,i)=>i)])];
    team.slots=Array(Math.ceil(order.length/width)*width).fill(null);
    const rank=f=>priority.indexOf(f.squadRole);
    [...soldiers].sort((a,b)=>rank(a)-rank(b)).forEach((f,i)=>{team.slots[order[i]]=f;});
    team.kind=kind;
  };
  team.swap=(a,b)=>{
    if(!team.slots[a] || !(b in team.slots) || a===b)return;
    [team.slots[a],team.slots[b]]=[team.slots[b],team.slots[a]];
    team.kind=null;
  };
  team.form('screen');
  return team;
}

// The front file sets the pace. Retain the offsets the player chose when
// the line wheels around the next bend. Never stack bodies at a blocked gate.
export function deployment(team,level,phys,placed=[]) {
  const [[x,z],[u,v]]=team.lane.path;
  const yaw=Math.atan2(u-x,v-z)+team.heading*Math.PI/9;
  const dx=Math.sin(yaw),dz=Math.cos(yaw);
  const rows=team.slots.flatMap((f,i)=>f?[{f,col:i%width-2,row:Math.floor(i/width)}]:[]);
  rows.sort((a,b)=>a.row-b.row || Math.abs(a.col)-Math.abs(b.col));
  for(const r of rows){
    const {radius,height}=r.f.ch.T;
    for(const advance of [0,.65,-.65,1.25,-1.25,2,-2,3,-3,4,-4]){
      const d=step*(1-r.row)+advance;
      const a=x+dx*d-dz*r.col*step,b=z+dz*d+dx*r.col*step;
      const y=level.groundAt(a,b);
      if(!Number.isFinite(y) || placed.some(p=>Math.hypot(p.at[0]-a,p.at[2]-b)<p.f.ch.T.radius+radius+.2))continue;
      if(phys.bodyBlocked([a,y+.36,b],radius,height-.32,r.f.ch.collider))continue;
      r.at=[a,y+.12,b];break;
    }
    if(!r.at)return null;
    r.yaw=yaw;
    r.slot={wing:(rows[0].col-r.col)*step,back:(r.row-rows[0].row)*step};
    placed.push(r);
  }
  return rows;
}

export function createBattle({cb,level,line,waves,mods,world,reset}) {
  const ranks=line.ranks,orders=ranks.orders;
  const field=mods.find(m=>m.id==='field'), pets=mods.find(m=>m.id==='pets');
  let exercise=false,watch=false,controlled=null,focus=null,plan=null;
  const live=()=>ranks.units.filter(activeFoe);
  const release=()=>{if(controlled)controlled.pilot=null;controlled=null;};
  const over=()=>!exercise?null:line.lost?'attack':waves.held?'defence':null;
  const stop=()=>{release();focus=null;};
  function choose(f,manual=true){
    if(!exercise || over() || plan || !(f===cb.hero && !manual || ranks.units.includes(f) && activeFoe(f)))return false;
    release();focus=f;
    if(manual)controlled=f;
    return true;
  }
  function prepare(){
    const ids=new Set(waves.muster());
    const groups=new Map();
    for(const f of ranks.units){
      if(!ids.has(f.id) || !f.dormant)continue;
      if(!groups.has(f.lane))groups.set(f.lane,[]);
      groups.get(f.lane).push(f);
    }
    if(!groups.size)return;
    const teams=[...groups.values()].map(company);
    stop();
    plan={teams,selected:teams[0].soldiers[0],wave:waves.readout().wave+1};
  }
  function launch(manual=true) {
    if(!plan || over() || !waves.canCall())return false;
    const placed=[],orders=[],assigned=new Set();
    for(const team of plan.teams){
      if(assigned.has(team.lane))return false;
      assigned.add(team.lane);
      const roster=team.slots.filter(Boolean);
      if(roster.length!==team.soldiers.length || !team.soldiers.every(f=>roster.includes(f)))return false;
      const rows=deployment(team,level,cb.phys,placed);
      if(!rows)return false;
      orders.push({team,rows});
    }
    if(!placed.some(r=>r.f===plan.selected))return false;
    for(const {team,rows} of orders)rows.forEach(({f,at,yaw,slot},i)=>{
      f.home=at;f.homeYaw=yaw;f.lane=team.lane;f.li=1;
      ranks.arrange(f,rows[0].f,i,slot);
    });
    const chosen=plan.selected;
    waves.call();plan=null;
    return choose(chosen,manual);
  }
  // A drill uses its own scene, never an undo log. Include unsaved works,
  // stationed companions, cargo and supplies as they stand before nightfall.
  function snapshot(){
    if(exercise || !waves.waitingForCall() || line.moving || field?.priority)return null;
    const meta=structuredClone(world.meta());
    (meta.world[level.name]??={}).forts=line.fortRows();
    return {meta,field:field?.snapshot(),posts:line.garrison(),party:pets?.readout().roster,
      mandates:line.industry?.sites.filter(s=>s.armed).map(s=>[s.b.id,s.armed]) || [],
      hero:{feet:[...cb.hero.ch.feet],yaw:cb.hero.ch.yaw,hp:cb.hero.hp,stamina:cb.hero.stamina}};
  }
  function begin(copy){
    if(exercise || !waves.waitingForCall() || !copy)return false;
    if(copy.meta.world[level.name].forts.length!==line.placements().length)return false;
    field?.restoreField(copy.field);
    const h=copy.hero;
    cb.hero.ch.teleport(h.feet,h.yaw);
    Object.assign(cb.hero,{hp:h.hp,stamina:h.stamina});
    pets?.restoreOrders(copy.party);
    for(const [id,place] of copy.posts)if(!line.station(id,place,true))return false;
    for(const [id,item] of copy.mandates)line.industry.assign(id,item);
    prepare();
    if(!plan)return false;
    exercise=true;reset();return true;
  }
  return {
    live,choose,snapshot,begin,launch,orders,
    issue(team,scope,kind,target){
      if(!orders || !exercise || plan || over())return false;
      return orders.issue(team,scope,kind,target,controlled);
    },
    counter(f){
      if(!orders || exercise || line.lost || waves.held || (f && !line.threats.includes(f)))return false;
      line.order('intercept',f);
      return line.intercept===(f || null);
    },
    lanes:level.line.lanes.filter(l=>l.path.length>1),
    get plan(){return plan;},
    get exercise(){return exercise;},
    get result(){return over();},
    get delegated(){return exercise || watch;},
    get controlled(){return controlled;},
    get focus(){return focus;},
    get info(){return focus && ranks.info(focus);},
    watch(){
      if(exercise || field?.priority || line.moving || line.lost || waves.held)return false;
      if(!watch)reset();
      watch=true;focus=cb.hero;return true;
    },
    resume(){if(watch){watch=false;stop();reset();}},
    input(it,pilot){
      if(controlled && activeFoe(controlled))controlled.pilot={
        move:it.move || [0,0],yaw:it.centerYaw ?? it.camYaw ?? controlled.ch.yaw,
        attack:!!(it.attack || it.attackPressed),guard:!!it.guard
      };
      return pilot.step();
    },
    // Called after the common combat, wave and building step, including
    // the case where the last soldier and the objective fall together.
    settle(){
      if(!exercise){
        if(watch && (line.lost || waves.held))this.resume();
        return;
      }
      if(over()){stop();return;}
      if(plan)return;
      if(waves.intermission){prepare();return;}
      if(focus && focus!==cb.hero && !activeFoe(focus)){
        const fallen=controlled;
        release();focus=live()[0] || cb.hero;
        if(fallen && focus!==cb.hero)return fallen;
      }
    }
  };
}
