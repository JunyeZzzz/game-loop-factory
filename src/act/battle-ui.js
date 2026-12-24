// The roster is read from the live wave. No saved unit indices or second
// battle clock. Sheets pause the simulation while the player decides.
import {approach} from './battle.js';
import {commands,divisions,flankPoint} from './tactics.js';

const el=(p,tag,cls,text)=>{
  const e=document.createElement(tag);
  if(cls)e.className=cls;
  if(text!=null)e.textContent=text;
  p.append(e);
  return e;
};
function button(p,text,press,on,cls=''){
  const b=el(p,'button',cls,text);
  b.type='button';b.onclick=press;
  if(on!=null)b.setAttribute('aria-pressed',String(on));
  return b;
}
const vitality=f=>Math.ceil(Math.max(0,f.hp))+'/'+Math.ceil(f.hpMax);
const skill=i=>i?.canCharge?'冲锋':i?.canRally?'鼓舞':'';
const caption=f=>f.side==='hero'?'主角':f.name;
const tip={
  captain:'靠近同队士兵鼓舞加速',rider:'朝镜头方向直线突进，撞上障碍停下',
  battery:'停下蓄弩，远射营火或设施。被贴身时只能近战',archer:'瞄准前方的守军或设施放箭',
  breach:'靠近设施持续攻击，破坏更快',shield:'正面举盾挡箭，防备侧袭'
};

function terrain(parent,level,extent){
  const canvas=el(parent,'canvas','routes');
  canvas.width=canvas.height=440;
  const ctx=canvas.getContext('2d');
  const [gx,gz]=level.line.guard.at;
  const loc=([x,z])=>[220-(x-gx)*180/extent,220-(z-gz)*180/extent];
  const tile=10;
  for(let i=0;i<440;i+=tile)for(let j=0;j<440;j+=tile){
    const h=level.groundAt(gx+(220-i)*extent/180,gz+(220-j)*extent/180) || 0;
    const k=Math.max(-8,Math.min(28,h*3));
    ctx.fillStyle='rgb('+(25+k)+','+(53+k)+','+(60+k)+')';ctx.fillRect(i,j,tile,tile);
  }
  return {loc,canvas,ctx};
}

// Read guard positions, ranges and physical obstacles directly from the
// scene. The ring is a deployment boundary, never a guarantee of line of fire.
function drawMap(parent,state,team,mode,select,place,order){
  const {level,battle:b}=state,p=b.plan,field=b.fieldArea;
  const [gx,gz]=level.line.guard.at,forts=b.orders?.targets() || [];
  const near=mode==='target';
  const extent=near?19:field?.far*.92 || Math.max(...b.lanes.map(l=>Math.hypot(l.path[0][0]-gx,l.path[0][1]-gz)));
  const {canvas,ctx,loc}=terrain(parent,level,extent),scale=180/extent;
  const xy=t=>loc([t.at[0],t.at[2]]);
  const center=[220,220],gold='#ffda81',red='#ff967e',mint='#85e3cc';
  canvas.setAttribute('aria-label','拖动队旗部署，点工事指定首攻。青线为弩塔最大射程');
  const ring=(point,r,fill,stroke,w=2)=>{
    ctx.beginPath();ctx.arc(...point,r,0,Math.PI*2);
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=w;ctx.stroke();}
  };
  function path(points,ink,width,dash=[]){
    ctx.strokeStyle=ink;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.beginPath();
    for(const pt of points)ctx.lineTo(...pt);
    ctx.stroke();ctx.setLineDash([]);
  }
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
  if(field && !near){
    ring(center,(field.near+field.far)*scale/2,null,'#e6ad5428',(field.far-field.near)*scale);
    for(const n of [field.near,field.far])ring(center,n*scale,null,'#e5b8709c',1.4);
  }
  for(const l of b.lanes)path(l.path.map(loc),'#a7bdad59',near?14:6);
  for(const s of level.solids){
    if(!s.half && !s.r || s.tag==='ground' || s.half?.[1]<.38)continue;
    const [x,y]=xy(s);
    if(x<0 || y<0 || x>440 || y>440)continue;
    if(s.r)ring([x,y],scale*s.r,'#0e1f2a');
    else{
      const [a,,c]=s.half;
      ctx.save();ctx.translate(x,y);ctx.rotate(-s.yaw);ctx.fillStyle='#10242d';
      ctx.fillRect(-a*scale,-c*scale,2*a*scale,2*c*scale);ctx.restore();
    }
  }
  for(const f of forts)if(f.def.shoots && f.manned!==false)
    ring(xy(f),f.def.shoots.r*scale,'#4bd9ba09','#73dac27a',1.3);
  const rows=b.layout();
  const who=p.selected;
  const squad=level.line.squad;
  const gun=who.squadRole==='battery'?squad.battery:who.squadRole==='archer'?squad:null;
  const front=rows?.find(r=>r.team===team).rows.find(r=>r.f===who);
  if(gun && front && !near){
    const point=xy(front),r=gun.range*scale;
    ctx.setLineDash([4,5]);ring(point,r,'#e4c7760d','#ffdda1b8',2);ctx.setLineDash([]);
  }
  const flags=p.teams.map((t,i)=>{
    const lane=approach(t,level);
    const start=loc(lane.path[0]),finish=t.target?xy(t.target):center;
    const ink=t===team?gold:red;
    const turn=t.via?loc([t.via[0],t.via[2]]):['left','right'].includes(t.order) && loc(flankPoint(level.line.squad.tactics,lane,[gx,gz],t.order));
    const pts=t.order==='auto'?lane.path.map(loc):turn?[start,turn,finish]:[start,finish];
    if(t.via)ring(turn,7,'#172a31',ink,3);
    if(t.order!=='hold')path(pts,ink,t===team?3:1.7,[7,6]);
    else ring(start,21,null,ink);
    const d=Math.hypot(start[0]-220,start[1]-220) || 1;
    // Put the number behind the formation. Dots stay on the exact spawn coordinates.
    const flag=start.map(a=>Math.max(18,Math.min(422,a+(a-220)*26/d)));
    return {t,start,flag,i,ink};
  });
  for(const t of forts){
    const [x,y]=xy(t),r=near?10:5;
    if(t===team.target)ring([x,y],r+6,null,gold,3);
    ctx.fillStyle=t.manned===false?'#859697':mint;
    ctx.strokeStyle='#0c232d';ctx.lineWidth=2;
    if(t.def.shoots)ring([x,y],r,ctx.fillStyle,ctx.strokeStyle);
    else{ctx.fillRect(x-r,y-r,2*r,2*r);ctx.strokeRect(x-r,y-r,2*r,2*r);}
  }
  ring(center,near?15:9,'#ffad4f','#642914',3);
  ring(center,near?7:4,'#fff3c6');
  if(team.order==='press')ring(center,near?21:14,null,gold);
  for(const {start,flag,i,ink} of flags){
    if(near)continue;
    const [x,y]=flag;
    path([start,flag],ink,2);
    ring(flag,16,ink,'#0b1e26',3);
    ctx.font='bold 20px sans-serif';ctx.fillStyle='#152632';ctx.fillText(i+1,x,y+1);
    for(const r of rows?.[i].rows || []){
      ring(xy(r),r.f===who?4.7:3,r.f===who?'#fff':ink,'#192a35',1);
    }
  }
  if(!near){
    path([[17,414],[17+scale*10,414]],'#bdd2cb',3);
    ctx.fillStyle='#c8d9d2';ctx.font='bold 15px sans-serif';ctx.fillText('10m',34,399);
  }
  const pos=e=>{
    const rect=canvas.getBoundingClientRect();
    return [440*(e.clientX-rect.left)/rect.width,440*(e.clientY-rect.top)/rect.height];
  };
  const world=([x,y])=>[gx+(220-x)/scale,gz+(220-y)/scale];
  const d=([x,y],[u,v])=>Math.hypot(x-u,y-v);
  function closest(list,point,to,max){
    let found;
    for(const item of list){
      const dist=d(point,to(item));
      if(dist<max){found=item;max=dist;}
    }
    return found;
  }
  let drag;
  canvas.onpointerdown=e=>{
    if(drag || e.button!==0)return;
    const at=pos(e);
    drag={id:e.pointerId,at,flag:!near && (closest(flags,at,m=>m.flag,22) || closest(flags,at,m=>m.start,17))};
    canvas.setPointerCapture(e.pointerId);
  };
  const marker=el(parent,'span','drop-point');
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId || near)return;
    const at=pos(e);
    marker.style.cssText='display:block;left:'+at[0]/4.4+'%;top:'+at[1]/4.4+'%';
    marker.classList.toggle('blocked',!b.inField(world(at)));
  };
  canvas.onlostpointercapture=()=>{drag=null;marker.style.display='none';};
  canvas.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    const {at,flag}=drag,point=pos(e);
    drag=null;marker.style.display='none';
    if(point.some(n=>n<0 || n>440))return;
    if(flag && d(point,at)<6)return select(flag.i);
    if(mode!=='split' && mode!=='via' && !flag){
      const fort=closest(forts,point,xy,near?23:11);
      if(fort && d(point,xy(fort))<d(point,center))return order('siege',fort);
      if(d(point,center)<(near?22:13))return order('press');
    }
    if(!near)place(flag?.t || team,world(point));
  };
  if(!rows)return '位置冲突，换个落点或调整阵形';
  if(gun && front){
    const [x,,z]=front.at,q=team.target?.at || [gx,0,gz];
    const d=Math.hypot(x-q[0],z-q[2]);
    return '射程 '+gun.range+' 米 · 距'+(team.target?.def?.name || '营火')+' '+Math.ceil(d)+' 米';
  }
}
// Draw the paused battle from the same compass as the pre-battle map.
// Only visible attackers appear on the defence side.
function fieldMap(parent,state,{order,unit,selected,select}){
  const {battle:b,level,cb,line}=state, orders=b.orders;
  const allies=b.exercise?b.live():line.threats,forts=orders.targets();
  const c=orders.guard.at;
  const points=[...allies.map(f=>f.ch.feet),...forts.map(t=>t.at),...(order?.at?[order.at]:[])];
  const extent=Math.max(16,...points.map(p=>Math.max(Math.abs(p[0]-c[0]),Math.abs(p[2]-c[2]))));
  const {canvas,ctx,loc}=terrain(parent,level,extent);
  const xy=p=>loc([p[0],p[2]]);
  const pick=b.exercise?forts:allies;
  canvas.setAttribute('aria-label',b.exercise?'点青色工事可选攻打目标':'点红色来敌可选截击目标');
  function path(points,color,width){
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();
    for(const point of points)ctx.lineTo(...point);
    ctx.stroke();
  }
  for(const lane of b.lanes)path(lane.path.map(loc),'#81969588',4);
  const route=order?.at || order?.target?.at || order?.guide?.ch.feet;
  if(route){
    const start=xy(order.unit[0].ch.feet),end=xy(route);
    const pts=[start,end];
    if(order.kind==='left'||order.kind==='right')pts.push(xy(c));
    ctx.setLineDash([10,6]);path(pts,'#ffdc81',5);ctx.setLineDash([]);
    ctx.beginPath();ctx.arc(...end,18,0,2*Math.PI);ctx.stroke();
  }
  function dot(point,ink,shape,r){
    const [x,y]=xy(point);
    ctx.strokeStyle='#10222c';ctx.lineWidth=3;ctx.fillStyle=ink;ctx.beginPath();
    if(shape==='square')ctx.rect(x-r,y-r,2*r,2*r);
    else if(shape==='flag'){ctx.moveTo(x,y-r);ctx.lineTo(x+r,y+r);ctx.lineTo(x-r,y+r);ctx.closePath();}
    else ctx.arc(x,y,r,0,2*Math.PI);
    ctx.fill();ctx.stroke();
  }
  for(const t of forts)dot(t.at,'#8ce7d4','square',9);
  dot(c,'#fff4da','square',12);
  if(cb.hero.hp>0)dot(cb.hero.ch.feet,'#95ebff','circle',10);
  for(const f of allies){
    const group=orders.team(f), lead=group && orders.leader(group)===f;
    const included=unit?.includes(f);
    dot(f.ch.feet,included?'#ffd072':'#fd8072',lead?'flag':'circle',lead?13:9);
  }
  if(selected){
    const point=selected.ch?.feet || selected.at;
    ctx.lineWidth=4;ctx.strokeStyle='#ffdb70';ctx.beginPath();
    ctx.arc(...xy(point),17,0,2*Math.PI);ctx.stroke();
  }
  canvas.onclick=e=>{
    const box=canvas.getBoundingClientRect();
    const x=440*(e.clientX-box.left)/box.width,y=440*(e.clientY-box.top)/box.height;
    let best=null,d=35;
    for(const t of pick){
      const [u,v]=xy(t.ch?.feet || t.at);
      const k=Math.hypot(x-u,y-v);
      if(k<d){best=t;d=k;}
    }
    if(best)select(best);
  };
}

function orderName(o){
  if(o?.via)return '途经标记点';
  if(o?.guide)return '护卫'+caption(o.guide);
  if(o?.kind==='siege')return '攻打'+o.target.def.name;
  return commands[o?.kind || 'auto'];
}

function fieldOrders(sheet,state,done){
  const {battle:b,line}=state,orders=b.orders,attack=b.exercise;
  const teams=orders.active(),forts=orders.targets();
  let team=orders.team(b.focus) || teams[0],scope='all',kind=null;
  let target=attack?null:line.intercept;
  function redraw(){
    sheet.replaceChildren();
    const head=el(sheet,'header');
    el(head,'h2','',attack?'战场军令':'指定截击');
    button(head,'返回战场',()=>done());
    const board=el(sheet,'div','war-board'),side=el(board,'div','war-map');
    const select=t=>{target=t;if(attack)kind='siege';redraw();};
    const order=kind && orders.preview(team,scope,kind,target,b.controlled);
    fieldMap(side,state,{order,unit:attack && orders.roster(team,scope) || null,selected:target,select});
    el(side,'small','','▲ 领队　● 士兵　■ 工事　·　已暂停');
    const area=el(board,'div','war-orders');
    const footer=el(sheet,'footer');
    if(!attack){
      el(area,'strong','','集火并派同行伙伴拦截');
      const row=el(area,'div','war-picks');
      for(const f of line.threats){
        const name=f.lane.name+' · '+caption(f);
        const option=button(row,name,()=>select(f),target===f);
        el(option,'small','',vitality(f)+(f.charge?'　冲锋':f.siegeDraw?'　蓄弩':f.gnawT?'　破坏':''));
      }
      el(area,'small','','只派协攻范围内的同行伙伴。留守者原地迎敌，守塔和托管主角优先瞄准。');
      if(line.intercept)button(footer,'解除截击',()=>{b.counter(null);done('已恢复自主迎击');});
      button(footer,target?'截击'+caption(target):'选择来敌',()=>{
        if(b.counter(target))done('截击 · '+caption(target));
      },null,'primary').disabled=!target;
      return;
    }
    const tab=el(area,'div','war-row');
    for(const [i,t] of teams.entries()){
      const lead=orders.leader(t);
      button(tab,(t.number || i+1)+' 队 · '+lead.lane.name,()=>{team=t;scope='all';kind=target=null;redraw();},team===t);
    }
    const lead=orders.leader(team);
    const part=el(area,'div','war-row');
    for(const [key,name] of Object.entries(divisions)){
      const n=orders.roster(team,key).length;
      if(!n || (key!=='all' && n===orders.roster(team).length))continue;
      button(part,name+' '+n,()=>{scope=key;redraw();},key===scope);
    }
    const current=new Set(orders.roster(team,scope).map(f=>orderName(orders.get(f))));
    el(area,'small','','领队 '+caption(lead)+' '+vitality(lead)+'　·　现令 '+[...current].join(' / '));
    const moves=el(area,'div','war-moves');
    const guide=team.row.includes(b.controlled)?b.controlled:lead;
    for(const k of ['left','right','press','hold','escort','auto']){
      const name=k==='escort' && guide===b.controlled?'跟我走':commands[k];
      const btn=button(moves,name,()=>{kind=k;target=null;redraw();},kind===k);
      if(k==='escort')btn.disabled=orders.roster(team,scope).every(f=>f===guide);
    }
    if(forts.length){
      const row=el(area,'div','war-forts');
      for(const [i,t] of forts.entries()){
        button(row,(i+1)+' '+t.def.name,()=>select(t),target===t);
      }
    }
    const help={
      left:'从进路左侧绕过前线，再直扑营火',right:'从进路右侧绕过前线，再直扑营火',
      press:'直扑营火，途中遇到近身拦截会还击',hold:'停留 '+orders.seconds+' 秒，远射继续开火，随后自主进攻',
      escort:'跟随'+caption(guide)+'，被护卫者阵亡后改随领队',auto:'清除这支队伍的旧令，恢复自主进攻',
      siege:target && '优先攻打'+target.def.name+'，耐久 '+vitality(target)
    };
    el(footer,'small','',kind?'拟下令 · '+help[kind]:(forts.length?'选行动，或点青色工事指定攻打目标':'选择本队行动'));
    function send(delegate){
      if(!b.issue(team,scope,kind,target))return;
      if(delegate)b.choose(b.controlled,false);
      done(lead.lane.name+' · '+divisions[scope]+' · '+orderName(order));
    }
    const covers=order?.unit.includes(b.controlled) && kind!=='auto' && order.guide!==b.controlled;
    if(covers)button(footer,'托管并执行',()=>send(true),null,'primary');
    if(!covers || order.unit.length>1)button(footer,covers?'自己继续手操':'下令',()=>send(false),null,covers?'':'primary').disabled=!order;
  }
  redraw();
}

export function createBattleUI({current,sync,exit,retry,start,settings,resumeOrders}) {
  const sheet=el(document.body,'dialog','war-table');
  const strip=el(document.body,'div','war-strip');
  const read=el(strip,'div','unit-read'),buttons=el(strip,'div','war-row');
  const aim=el(document.body,'div','war-aim');
  const guardButton=document.querySelector('.touch-btn.guard');
  let last='',panel='',previous=null;
  strip.hidden=aim.hidden=true;
  const close=()=>{sheet.close();panel='';};
  const back=()=>{close();sync();};
  function open(id){
    panel=id;sheet.dataset.panel=id;sheet.replaceChildren();
    if(document.pointerLockElement)document.exitPointerLock();
    if(!sheet.open)sheet.showModal();
  }
  function leave(){close();exit();}
  let receipt='',receiptEnd=0;
  function done(message){
    close();resumeOrders(message);
    receipt=message || '';receiptEnd=current().cb.time+2.5;
    update();
  }
  function command(){
    const state=current(),b=state.battle;
    if(sheet.open || !b.orders || b.plan || b.result || state.line.lost ||
      !(b.exercise?b.orders.active().length:state.line.threats.length))return;
    open('orders');fieldOrders(sheet,state,done);
  }
  function dismiss(){
    if(panel==='orders')done();
    else if(panel==='troops')back();
    else if(panel!=='busy')leave();
  }
  sheet.oncancel=e=>{e.preventDefault();dismiss();};
  function stages(){
    const {level,line}=current(),chapters=level.waves.watch.chapters || [];
    const profiles=[{name:'常规',hint:'原有兵力与进路'},...(level.line.squad.challenges || [])];
    let night=settings()?.night ?? Math.min(level.cycle,Math.max(0,chapters.length-1));
    let difficulty=settings()?.difficulty || 0;
    function render(){
      open('stages');
      const head=el(sheet,'header');
      el(head,'h2','','选关演练');
      button(head,'返回营地',leave);
      el(sheet,'small','','沿用当前伙伴与 '+line.placements().length+' 座设施，胜负和消耗不写入营地');
      const row=el(sheet,'div','stage-grid');
      chapters.forEach(({name,table},i)=>{
        const pick=button(row,'第 '+(i+1)+' 夜',()=>{night=i;render();},night===i);
        el(pick,'strong','',name);
        el(pick,'small','',(table || level.waves.table).length+' 波');
      });
      const choice=el(sheet,'div','stage-grid');
      profiles.forEach(({name},i)=>button(choice,name,()=>{difficulty=i;render();},difficulty===i));
      el(sheet,'p','war-tip',profiles[difficulty].hint);
      const foot=el(sheet,'footer');
      const enter=defence=>start({night,difficulty,defence,name:profiles[difficulty].name});
      button(foot,'守方挑战',()=>enter(true));
      button(foot,'进攻布阵',()=>enter(false),null,'primary');
    }
    render();
  }
  let mode='map';
  function plan(message=''){
    const state=current(),{battle:b,waves,level}=state,p=b.plan,who=p.selected;
    const team=p.teams.find(t=>t.soldiers.includes(who));
    const active=p.teams.indexOf(team),focused=team.slots.indexOf(who);
    open('plan');
    const head=el(sheet,'header');
    el(head,'h2','',settings().name+' · 第 '+(level.cycle+1)+' 夜  '+p.wave+'/'+waves.readout().of+' 波');
    const actions=el(head,'div','war-row');
    button(actions,'选关',stages);
    button(actions,'退出演练',leave);
    const board=el(sheet,'div','war-board'),side=el(board,'div','war-map');
    const change=(next,msg)=>{mode=next;plan(msg);};
    const select=i=>{
      const t=p.teams[i];
      if(mode==='merge' && t!==team){
        if(!b.merge(team,t))return plan('这里挤不下整队，先换块空地');
      }else if(t!==team)p.selected=t.soldiers[0];
      change('map');
    };
    const place=(t,at)=>{
      if(!b.fieldArea || mode==='merge')return;
      if(mode==='via'){
        if(!b.waypoint(team,at))return plan('途经点受阻，试试旁边的空地');
        return change('map');
      }
      if(mode==='split' && t!==team)return plan('选金色队旗里的兵，再点空地');
      if(!b.deploy(t,at,mode==='split'))return plan(b.inField(at)?'地形或队伍挡路，换块空地':'请在金色环带内、远离工事部署');
      if(t!==team)p.selected=t.soldiers[0];
      change('map');
    };
    const order=(kind,target=null)=>{
      if(!b.orders)return;
      team.order=kind;team.target=target;
      if(kind!=='press' && kind!=='siege')team.via=null;
      change('map');
    };
    const chart=el(side,'div','chart');
    const range=drawMap(chart,state,team,mode,select,place,order);
    const hint={target:'点青色工事或中间的营火，指定首攻',split:'点金色环带，将'+who.name+'单独派出',
      via:'点地图设途经点，绕开正面火力',merge:'选另一队并入，沿用对方的军令',grid:'点士兵再点空位，或拖动换位'};
    el(side,'small',message?'blocked':'',message || hint[mode] || range || '拖队旗到金色环带 · 青线为弩塔射程');
    const area=el(board,'div','war-orders');
    const row=()=>el(area,'div','war-row');
    const tabs=row();tabs.classList.add('ranks');
    p.teams.forEach((t,i)=>button(tabs,(i+1)+' 队 · '+t.soldiers.length+' 人',()=>select(i),i===active));
    const toggle=id=>()=>change(mode===id?'map':id);
    if(mode!=='grid'){
      const roster=row();roster.classList.add('ranks');
      for(const f of team.slots)if(f)button(roster,f.name,()=>{p.selected=f;plan();},f===who);
    }
    const tools=row();
    if(b.fieldArea){
      button(tools,mode==='split'?'取消分兵':'分兵',toggle('split'),mode==='split').disabled=team.soldiers.length===1;
      if(p.teams.length>1)button(tools,mode==='merge'?'取消合队':'合队',toggle('merge'),mode==='merge');
    }
    button(tools,mode==='grid'?'收起阵形':'阵形',toggle('grid'),mode==='grid');
    if(b.orders)button(tools,mode==='target'?'返回全图':'指定首攻',toggle('target'),mode==='target');
    if(mode==='grid'){
      const routes=row();
      for(const lane of b.lanes){
        button(routes,lane.name || lane.id,()=>{team.lane=lane;team.anchor=null;plan();},!team.anchor && lane===team.lane);
      }
      const forms=row();
      for(const [id,name] of [['screen','横阵'],['wedge','楔阵'],['column','纵队']])
        button(forms,name,()=>{team.form(id);plan();},team.kind===id);
      for(const [k,name] of [[1,'↖'],[0,'↑'],[-1,'↗']])
        button(forms,name,()=>{team.heading=k;plan();},team.heading===k).title='出发朝向';
      const grid=el(area,'div','war-grid');
      team.slots.forEach((f,i)=>{
        const b=button(grid,f?.name || '＋',()=>{
          if(f)p.selected=f;
          else team.swap(focused,i);
          plan();
        },f===who,f?'soldier':'empty');
        b.setAttribute('aria-label',(Math.floor(i/5)+1)+'排'+(i%5+1)+'列 '+(f?.name || '空位'));
        if(f){b.draggable=true;b.ondragstart=e=>e.dataTransfer.setData('text/plain',String(i));}
        b.ondragover=e=>e.preventDefault();
        b.ondrop=e=>{
          e.preventDefault();
          const from=Number(e.dataTransfer.getData('text/plain'));
          if(!team.slots[from])return;
          p.selected=team.slots[from];team.swap(from,i);plan();
        };
      });
    }else if(b.orders){
      const starts=row();
      if(b.fieldArea)button(starts,team.via?'撤点':mode==='via'?'取消':'途经',()=>{
        if(team.via){team.via=null;change('map');}else toggle('via')();
      },mode==='via' || !!team.via);
      for(const [id,label] of [['auto','自主'],['left','左翼'],['right','右翼'],['hold','等'+b.orders.seconds+'秒'],['press','直攻']])
        button(starts,label,()=>order(id),id===team.order);
      const target=team.target;
      const mission=target?'首攻 '+(target.def.name || target.name || '工事')+' · 耐久 '+Math.ceil(target.hp):commands[team.order];
      el(area,'div','mission',(team.via?'绕行 → ':'')+mission+'　'+(team.anchor?'野外部署':team.lane.name || team.lane.id));
    }
    const foot=el(sheet,'footer');
    const note=el(foot,'small','',tip[who.squadRole] || '击破守点');
    function begin(manual){
      if(!b.launch(manual)){plan('位置受阻，请调整阵位或进路');return;}
      back();
    }
    button(foot,'全军托管',()=>begin(false));
    button(foot,'操控'+who.name+'出击',()=>begin(true),null,'primary');
  }
  function troops(fallen) {
    const {battle,cb}=current();
    if(!battle.exercise || battle.result || battle.plan)return;
    open('troops');
    el(sheet,'h2','',fallen?fallen.name+'阵亡 · 选择接替者':'切换战场视角');
    el(sheet,'small','','战场已暂停　·　换人后原单位由 AI 接管');
    const list=el(sheet,'div','war-list');
    for(const f of [...battle.live(),cb.hero]){
      const row=el(list,'div','war-row');
      const label=f===cb.hero?'守方主角':(f.lane.name || '')+' · '+caption(f);
      el(row,'span','',label+'　'+(f.hp<=0?'等待复起':vitality(f)));
      const pick=manual=>{if(battle.choose(f,manual))back();};
      button(row,'跟看',()=>pick(false),f===battle.focus && !battle.controlled);
      if(f!==cb.hero)button(row,'接手',()=>pick(true),f===battle.controlled);
    }
    const foot=el(sheet,'footer');
    button(foot,'退出演练',leave);
    button(foot,fallen?'继续旁观':'继续',back,null,'primary');
  }
  function result(){
    const {battle,line,waves,level}=current();
    const won=battle.result==='attack';
    open('result');
    el(sheet,'small','',(battle.defending?'守方挑战':'进攻演练')+' · '+settings().name+' · 第 '+(level.cycle+1)+' 夜，第 '+waves.readout().wave+' 波');
    el(sheet,'h2','',won?'攻破了'+level.line.guard.name:'守方守住了'+level.line.guard.name);
    el(sheet,'p','', '守点耐久 '+Math.ceil(line.durability)+'　·　剩余设施 '+line.placements().length+' 座');
    el(sheet,'small','','回营后保留演练前的布防、物资和时间。');
    const foot=el(sheet,'footer');
    button(foot,'选关',stages);
    button(foot,battle.defending?'再次挑战':'重排再战',retry);
    button(foot,'返回营地',leave,null,'primary');
  }
  function update(){
    const {battle:b,line,cb,waves,above,device,level,project}=current();
    const f=b?.focus,manual=b?.controlled,i=b?.info;
    const action=manual && skill(i);
    const role=!b?.delegated?'':manual?'pilot':'watch';
    if(role!==last){
      last=role;strip.hidden=!role;
      if(role)document.body.dataset.war=role;
      else delete document.body.dataset.war;
    }
    document.body.toggleAttribute('data-drill',!!b?.exercise);
    document.body.toggleAttribute('data-special',!!action);
    const skillName=action || '格挡';
    if(guardButton && guardButton.textContent!==skillName)guardButton.textContent=skillName;
    aim.hidden=!manual || !i?.gun || sheet.open;
    if(!aim.hidden){
      const t=i.target;
      const at=t && [...(t.ch?.feet || t.at)];
      if(at)at[1]+=(t.ch?.T.height || t.def?.solid || t.solid || 1)*.57;
      const xy=at && project(at);
      aim.classList.toggle('found',!!xy);
      aim.style.left=xy?xy[0]+'px':'50%';
      aim.style.top=xy?xy[1]+'px':'42%';
    }
    if(!f){previous=null;receipt='';return;}
    const w=waves.readout(),hero=f===cb.hero;
    const tag=manual?'手操':above?'俯视':'旁观';
    const keys=device==='touch'?'':device==='pad'?'X ':'J ';
    const special=device==='touch'?'':device==='pad'?'RB ':'K ';
    const state=f.charge?'冲锋中':f.siegeDraw?'蓄力 '+Math.floor(f.siegeDraw*100)+'%':
      f.gnawT?'破坏 '+Math.round(f.gnawT*100)+'%':i?.cool>0?'冷却 '+i.cool.toFixed(1)+'s':'';
    const control=manual?'　'+keys+(i.gun?'射击':i.pinned?'近身反击':'攻击 / 按住破坏')+(action?'　'+special+action:''):'　AI 接管';
    const hp=b.exercise?'　'+level.line.guard.name+' '+Math.ceil(line.durability):'';
    const target=i?.target;
    const mark=target && (target===cb.hero?'主角':target.name || target.def?.name);
    const task=b.orders?.get(f);
    const order=task && !manual ? orderName(task)+(task.until?' '+Math.ceil(task.until-cb.time)+'s':'') : '';
    const notice=b.orders?.team(f)?.notice;
    const label=receipt && cb.time<receiptEnd?receipt:notice && cb.time<notice.until?notice.text:order;
    const compact=device==='touch' || innerWidth<760;
    const brief=label || [state,mark && '→ '+mark].filter(Boolean).join(' ') || tag;
    const text=compact && !b.exercise ? '主角旁观'+(label?' · '+label:'') :
      compact?caption(f)+' '+(f.hp>0?vitality(f):'等待复起')+' · '+brief:(label?label+'　':'')+tag+' · '+caption(f)+' '+(f.hp<=0?'等待复起':vitality(f))+hp+control+(mark?' → '+mark:'')+(state?'　'+state:'');
    if(read.textContent!==text)read.textContent=text;
    const canOrder=b.orders && (b.exercise || line.threats.length>0);
    const key=[role,f.id,above,compact,b.defending,w.wave,waves.intermission,!!waves.canCall(),!!canOrder].join('/');
    if(previous===key)return;
    previous=key;buttons.replaceChildren();
    if(canOrder)button(buttons,b.exercise?'军令':'截击',command,null,'war-orders-button');
    if(!b.exercise){
      if(waves.canCall())button(buttons,waves.intermission?'下一波':'开战',()=>{
        waves.requestCall();
        if(waves.choice()){b.resume();sync();}
      });
      button(buttons,'接手主角',()=>{b.resume();sync();},null,'primary');
      button(buttons,'俯视守营',()=>sync(true));
      if(b.defending)button(buttons,'退出挑战',leave);
    }else{
      if(!hero)button(buttons,manual?'交给 AI':'接手此人',()=>{b.choose(f,!manual);sync();},null,'primary');
      button(buttons,'换人',()=>troops());
      button(buttons,above?'跟随':'俯视',()=>{if(manual)b.choose(f,false);sync(!above);});
      button(buttons,'退出演练',leave);
    }
    if(compact && buttons.childElementCount>3){
      const extra=[...buttons.children].slice(-2);
      const more=button(buttons,'更多',()=>expand(extra[0].hidden));
      function expand(open){
        for(const e of extra)e.hidden=!open;
        more.textContent=open?'收起':'更多';
        more.setAttribute('aria-expanded',String(open));
      }
      expand(false);
    }
  }
  return {
    update,close,troops,result,command,stages,
    get open(){return sheet.open;},
    busy(){open('busy');el(sheet,'h2','','正在集结部队…');},
    deploy(){mode='map';plan();}
  };
}
