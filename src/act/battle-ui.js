// The roster is read from the live wave. No saved unit indices or second
// battle clock. Sheets pause the simulation while the player decides.
import {deployment} from './battle.js';
import {commands,divisions} from './tactics.js';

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

function drawMap(parent,state,team,select){
  const {line,level,battle}=state;
  const [gx,gz]=level.line.guard.at;
  const extent=Math.max(1,...battle.lanes.flatMap(l=>l.path.map(([x,z])=>Math.max(Math.abs(x-gx),Math.abs(z-gz)))));
  const {canvas,ctx,loc}=terrain(parent,level,extent);
  canvas.setAttribute('aria-label','点选进路。金线为本队，红线为友军，青色方块为守方建筑');
  const labels=[];
  ctx.lineJoin='round';ctx.textAlign='center';ctx.font='bold 21px sans-serif';
  for(const lane of battle.lanes){
    const group=battle.plan.teams.find(t=>t.lane===lane);
    const ink=team.lane===lane?'#ffd588':group?'#ff9176':'#b2cfc7';
    ctx.strokeStyle=ctx.fillStyle=ink;
    const path=lane.path.map(loc);
    ctx.lineWidth=group?6:2;ctx.beginPath();
    for(const xy of path)ctx.lineTo(...xy);
    ctx.stroke();
    const [[x,y],[a,b]]=path;
    labels.push({lane,path,x:Math.min(384,Math.max(x,56)),y:y+(y<220?-19:23),ink});
    if(!group)continue;
    const facing=Math.atan2(b-y,a-x)-group.heading*Math.PI/9;
    ctx.save();ctx.translate(x,y);ctx.rotate(facing);
    ctx.beginPath();ctx.moveTo(35,0);ctx.lineTo(17,10);ctx.lineTo(17,-10);ctx.fill();ctx.restore();
    // Preview the same terrain-adjusted positions that will launch.
    ctx.lineWidth=2;ctx.strokeStyle='#1a2630';
    for(const {at,f} of deployment(group,level,state.cb.phys) || []){
      const focus=f===battle.plan.selected;
      ctx.fillStyle=focus?'#fff':ink;
      ctx.beginPath();ctx.arc(...loc([at[0],at[2]]),focus?7:4.5,0,Math.PI*2);
      ctx.fill();ctx.stroke();
    }
  }
  ctx.fillStyle='#80ebdd';ctx.strokeStyle='#10232c';ctx.lineWidth=2;
  const posts=line.placements();
  for(const t of posts){
    const [x,y]=loc([t.at[0],t.at[2]]);
    ctx.fillRect(x-5,y-5,10,10);ctx.strokeRect(x-5,y-5,10,10);
  }
  ctx.fillStyle='#fff4db';ctx.beginPath();ctx.arc(220,220,8,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.textBaseline='middle';ctx.lineWidth=5;
  for(const {lane,x,y,ink} of labels){
    ctx.strokeText(lane.name || lane.id,x,y);
    ctx.fillStyle=ink;ctx.fillText(lane.name || lane.id,x,y);
  }
  canvas.onclick=e=>{
    const bounds=canvas.getBoundingClientRect();
    const x=440*(e.clientX-bounds.left)/bounds.width,y=440*(e.clientY-bounds.top)/bounds.height;
    if(Math.hypot(x-220,y-220)<50)return;
    let nearest=null,distance=32;
    for(const mark of labels){
      if(Math.abs(mark.x-x)<55 && Math.abs(mark.y-y)<26)return select(mark.lane);
      for(let i=1;i<mark.path.length;i++){
        const [a,b]=mark.path[i-1],dx=mark.path[i][0]-a,dy=mark.path[i][1]-b;
        const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy || 1)));
        const d=Math.hypot(x-a-t*dx,y-b-t*dy);
        if(d<distance){nearest=mark.lane;distance=d;}
      }
    }
    if(nearest)select(nearest);
  };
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
      button(tab,(i+1)+' 队 · '+lead.lane.name,()=>{team=t;scope='all';kind=target=null;redraw();},team===t);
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

export function createBattleUI({current,sync,exit,retry,resumeOrders}) {
  const sheet=el(document.body,'dialog','war-table');
  const strip=el(document.body,'div','war-strip');
  const read=el(strip,'div','unit-read'),buttons=el(strip,'div','war-row');
  const aim=el(document.body,'div','war-aim');
  const guardButton=document.querySelector('.touch-btn.guard');
  let last='',panel='',active=0,previous=null;
  strip.hidden=aim.hidden=true;
  const close=()=>{sheet.close();panel='';};
  const back=()=>{close();sync();};
  function open(id){
    panel=id;sheet.replaceChildren();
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
  function plan(){
    const state=current(),{battle,waves,line,level}=state;
    const p=battle.plan;
    const team=p.teams[active],who=p.selected;
    const focused=team.slots.indexOf(who);
    open('plan');
    const head=el(sheet,'header');
    el(head,'h2','', '进攻演练　'+(level.cycle+1)+' 夜 · '+p.wave+' / '+waves.readout().of+' 波');
    button(head,'退出演练',leave);
    const board=el(sheet,'div','war-board'),side=el(board,'div','war-map');
    const taken=lane=>p.teams.some(t=>t.lane===lane && t!==team);
    const select=lane=>{if(!taken(lane)){team.lane=lane;plan();}};
    drawMap(side,state,team,select);
    el(side,'small','',level.line.guard.name+' '+Math.ceil(line.durability)+'　·　设施 '+line.placements().length+'　·　驻守 '+line.garrison().length);
    const area=el(board,'div','war-orders');
    if(p.teams.length>1){
      const tabs=el(area,'div','war-row');
      p.teams.forEach((t,i)=>button(tabs,(i+1)+' 队 · '+t.soldiers.length+' 人',()=>{
        active=i;p.selected=t.soldiers[0];plan();
      },i===active));
    }
    const routes=el(area,'div','war-row');
    el(routes,'span','','进路');
    for(const lane of battle.lanes){
      button(routes,lane.name || lane.id,()=>select(lane),lane===team.lane).disabled=taken(lane);
    }
    const forms=el(area,'div','war-row');
    for(const [id,name] of [['screen','横阵'],['wedge','楔阵'],['column','纵队']])
      button(forms,name,()=>{team.form(id);plan();},team.kind===id);
    for(const [k,name] of [[1,'↖'],[0,'↑'],[-1,'↗']])
      button(forms,name,()=>{team.heading=k;plan();},team.heading===k).title='出发朝向';
    el(area,'small','','↑ 前排朝向营地　·　点选士兵，再点空位移动或拖动换位');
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
    el(area,'div','war-tip',who.name+'　'+vitality(who)+'　'+(tip[who.squadRole] || '击破守点'));
    const foot=el(sheet,'footer');
    const note=el(foot,'small','','主角由 AI 守营，战损和收获只留在演练内');
    function begin(manual){
      if(!battle.launch(manual)){note.textContent='出发位置受阻，请调整阵位或进路';return;}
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
    el(sheet,'small','','进攻演练　·　第 '+(level.cycle+1)+' 夜，第 '+waves.readout().wave+' 波');
    el(sheet,'h2','',won?'攻破了'+level.line.guard.name:'守方守住了'+level.line.guard.name);
    el(sheet,'p','', '守点耐久 '+Math.ceil(line.durability)+'　·　剩余设施 '+line.placements().length+' 座');
    el(sheet,'small','','回营后保留演练前的布防、物资和时间。');
    const foot=el(sheet,'footer');
    button(foot,'重排再战',retry);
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
    const text=(label?label+'　':'')+tag+' · '+caption(f)+' '+(f.hp<=0?'等待复起':vitality(f))+hp+control+(mark?' → '+mark:'')+(state?'　'+state:'');
    if(read.textContent!==text)read.textContent=text;
    const canOrder=b.orders && (b.exercise || line.threats.length>0);
    const key=[role,f.id,above,w.wave,!!waves.canCall(),!!canOrder].join('/');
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
    }else{
      if(!hero)button(buttons,manual?'交给 AI':'接手此人',()=>{b.choose(f,!manual);sync();},null,'primary');
      button(buttons,'换人',()=>troops());
      button(buttons,above?'跟随':'俯视',()=>{if(manual)b.choose(f,false);sync(!above);});
      button(buttons,'退出演练',leave);
    }
  }
  return {
    update,close,troops,result,command,
    get open(){return sheet.open;},
    busy(){open('busy');el(sheet,'h2','','正在集结部队…');},
    deploy(){active=0;plan();}
  };
}
