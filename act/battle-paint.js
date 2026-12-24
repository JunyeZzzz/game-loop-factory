// Small depth-tested marks in the action batch. No sprites, labels, extra
// lights or screen-space overlays. Shape and direction survive a palette swap.
import {Color} from 'three';
import {flightTail} from './battle-cues.js';

const rgb=hex=>new Color(hex).toArray();
const white=rgb('#fffde3'), gold=rgb('#ffb134'), heavy=rgb('#83edff'), cold=rgb('#c3ffff'),
  hot=rgb('#ff6544'), ash=rgb('#502d36'), shadow=rgb('#16324c'), leaf=rgb('#69ffb0'),
  volt=rgb('#edd4ff'), rust=rgb('#de6141'), dust=rgb('#ffdd91');
const pool={water:heavy,ice:cold,frost:cold,blaze:gold,oil:dust,fire:hot,steam:white,thunder:volt};
const {sin,cos}=Math;
const mix=(a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])];
const rise=(a,h)=>[a[0],a[1]+h,a[2]];

export function battlePaint({vertex,band,offset,ring,right,up,reduced}) {
  // Camera-facing tapered stroke between actual world points.
  function stroke(a,b,p,q,ink,fade=.8) {
    const x=b[0]-a[0], y=b[1]-a[1], z=b[2]-a[2];
    const u=x*up.x+y*up.y+z*up.z, v=-(x*right.x+y*right.y+z*right.z);
    const d=Math.hypot(u,v);
    if(d<.001)return;
    const edge=(at,w)=>offset(at,u*w/d,v*w/d);
    band(edge(a,-p),edge(b,-q),edge(b,q),edge(a,p),ink,fade);
  }
  function flight(ar,overhead) {
    const tail=flightTail(ar);
    if(!tail)return;
    const [a,b,c]=tail;
    const ink=ar.from.side==='foe'?hot:ar.spec.pierce?heavy:gold;
    const w=(overhead?.125:.064)*(ar.spec.pierce?1.22:1);
    stroke(a,b,0,w*.72,ink,.02);
    stroke(b,c,w*.72,w,ink,.55);
    stroke(b,c,0,w*.43,white);
  }
  function draw(q,k,u,overhead) {
    const a=q.at,yaw=q.yaw || 0,s=sin(yaw),c=cos(yaw);
    const local=(x,z,y=.12)=>[a[0]+c*x+s*z,a[1]+y,a[2]+c*z-s*x];
    const w=overhead?1.23:1;
    switch(q.fx){
      case 'footprint': {
        // Staggered cloven prints. The broad end faces the way the foot went.
        const x=q.left?-.11:.11;
        for(const sign of [-1,1]) {
          for(const [d,ink] of [[.19,ash],[.125,dust]]){
            vertex(local(x+sign*.04,-.24),ink,.25);
            vertex(local(x+sign*.065,.16),ink,.85);
            vertex(local(x+sign*(.065+d),.25),ink,.85);
          }
        }
        break;
      }
      case 'gnaw': {
        // Stop immediately on an interrupted attack. No countdown inferred
        // from wall time or from distance to a building.
        const f=q.actor,target=f?.steerOut?.gnaw;
        if(!target || f.gone || f.obscured || f.hp<=0 || f.gnawT<.35 ||
          target.hp<=0 || target.at!==q.site)break;
        // Outside the attacker's silhouette and health strip. From above a
        // tight ring at the victim's feet disappears under the first rank.
        const r=Math.min(3,Math.max(.65,q.r))+(overhead?2.55:1.82);
        const span=.43*f.gnawT;
        ring(r,.22,.64,ash,yaw-.48,.96);
        ring(r-.08,.25,.47,hot,yaw-span,2*span);
        ring(r-.14,.27,.12,dust,yaw-span*.88,span*1.76);
        break;
      }
      case 'supply': {
        // Receipt of a completed transaction. No persistent range discs.
        const fort=q.kind==='fort', scroll=q.kind==='shot';
        const ink=fort?gold:scroll?volt:leaf, h=scroll?.45:fort?2.2:1.65;
        const end=rise(a,h);
        const v=1-k;
        if(!reduced && v<.65)for(let i=0;i<4;i++){
          const t=(v-.042*i)/.51;
          if(t<0 || t>1)continue;
          const p=rise(mix(rise(q.source,1.8),end,t),1.8*4*t*(1-t));
          const r=(.14-i*.022)*w;
          band(offset(p,0,r),offset(p,-r,0),offset(p,0,-r),offset(p,r,0),i?ink:white,.96);
        }
        if(reduced || v>.4){
          const p=rise(end,reduced?0:(v-.4)*.7),r=.29*w;
          const bar=(x,y,X,Y,width)=>stroke(offset(p,x*r,y*r),offset(p,X*r,Y*r),width*r,width*r,ink,1);
          if(fort)for(const d of [-.45,.35]){bar(-1,d,0,d+.62,.23);bar(0,d+.62,1,d,.23);}
          else if(scroll)for(const sign of [-1,1]){bar(0,-1.3,sign,0,.22);bar(sign,0,0,1.3,.22);}
          else {bar(-1,0,1,0,.32);bar(0,-1,0,1,.32);}
        }
        break;
      }
      case 'breach': {
        // A short inward slash on the damaged side, never a whole-screen flash.
        const r=Math.max(.48,Math.min(q.r,3));
        const edge=r+(overhead?2.3:1.62)*(1-u);
        ring(edge,.29,.46,hot,yaw-.55,1.1);
        ring(edge-.07,.31,.19,white,yaw-.46,.92);
        for(const i of [-1,0,1])
          stroke(local(i*.32,r+.67,.28),local(i*.65,r-.35,.53+u*.72),.15,0,i?hot:white);
        break;
      }
      case 'bind': {
        const f=q.actor;
        if(f.gone || f.obscured || f.hp<=0 || f.freeze<=0 || Math.hypot(f.ch.feet[0]-a[0],f.ch.feet[2]-a[2])>1)break;
        const r=Math.min(1,f.ch.T.radius+.26);
        for(let i=0;i<5;i++){
          const ang=i*1.257, h=(i%2?.87:1.22)*(.69+.31*Math.min(1,u*4));
          const at=(d,y,t=0)=>local(sin(ang+t)*d,cos(ang+t)*d,y);
          const tip=at(r*1.56,h);
          vertex(tip,white);vertex(at(r,.08,-.56),heavy);vertex(at(r,.08),cold);
          vertex(tip,cold);vertex(at(r,.08),shadow);vertex(at(r,.08,.56),heavy);
        }
        break;
      }
      case 'reaction': {
        const ink=pool[q.kind] || white;
        const r=q.r*(.33+.64*u);
        if(q.via) {
          const start=rise(q.via,.28),end=rise(a,.28),spark=q.kind==='thunder';
          let last=start;
          for(let i=1;i<=6;i++){
            const p=mix(start,end,i/6);
            if(i<6 && spark){p[0]+=(i%2?1:-1)*.19;p[2]+=(i%2?1:-1)*.22;}
            if(spark || i===1+Math.floor(u*5)) {
              stroke(last,p,.125,.115,spark?volt:ink);
              stroke(last,p,.055,.035,white);
            }
            last=p;
          }
        }
        for(let i=0;i<3;i++)
          ring(r,.16,.14,ink,i*2.094+u*.42,1.58);
        break;
      }
      case 'cast': {
        // Instant skills resolve at contact. Broken curls at each end echo
        // their direction without drawing another projectile or a solid beam.
        const end=q.to, ink=q.ally?leaf:hot;
        const n=Math.hypot(end[0]-a[0],end[2]-a[2]) || 1;
        const l=Math.min(.28,1.9/n);
        const point=t=>rise(mix(a,end,t),.12+.18*sin(Math.PI*t));
        const d=l*(.7+.3*u);
        stroke(point(.02),point(d),w*.2*k,0,ink);
        stroke(point(.01),point(.68*d),.1*k,0,white);
        for(let i=1;i<=3;i++){
          const t=.12+i*.17+u*.11;
          stroke(point(t),point(t+Math.min(.09,.65/n)),.036*w,.11*w,ink,.1);
        }
        stroke(point(1-d*.54),point(1),0,.16,ink);
        break;
      }
      case 'tracer': {
        const pen=q.pierce?heavy:gold;
        const turn=q.direction?Math.atan2(q.direction[0],q.direction[2]):0;
        const at=(x,z)=>[a[0]+cos(turn)*x+sin(turn)*z,a[1],a[2]+cos(turn)*z-sin(turn)*x];
        const r=w*(.7+.45*k);
        for(const side of [-1,1]) {
          const p=at(side*r*.67,-r*(.12+.31*u));
          stroke(a,p,.22*k,.02,pen);
          stroke(a,p,.09*k,0,white);
        }
        stroke(a,at(0,.85*r),.15*k,.01,white);
        break;
      }
      case 'flare':case 'shield':case 'chip': {
        // Hard deflection splits sideways. A real hit closes into a
        // bright point. Stone/wood gets only two dull chips.
        const block=q.fx==='shield',stuck=q.fx==='chip';
        const ink=block?heavy:stuck?dust:q.pierce?heavy:gold;
        const r=(.39+.47*u)*w*(stuck?.59:1);
        if(block)stroke(offset(a,-.48,.46),offset(a,.48,-.46),.12*k,.12*k,white);
        for(let i=0;i<(stuck?2:4);i++){
          const ang=block?.4+i*.79:i*1.571+.53;
          const p=d=>offset(a,sin(ang)*d,cos(ang)*d+.15*u);
          stroke(p(block?r*.59:.02),p(r),.155*k,.01,ink);
          if(!stuck)stroke(p(.04),p(r*.8),.076*k,0,white);
        }
        break;
      }
      default:return false;
    }
    return true;
  }
  return {draw,flight};
}
