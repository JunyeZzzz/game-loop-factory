// One dress mesh per obstacle. Volume and orientation come from the simulation.
// Both styles share the surface outline, including the slope under its rim.
import * as T from 'three';
import { stampMap } from './range-art.js';
import { craft } from './finery.js';

const paint={water:['#147ca7','#99faff'],oil:['#3e2729','#ffb25c'],fire:['#d6381d','#ffbb49'],
  blaze:['#be2815','#ffdf68'],ice:['#67d5fa','#dbffff'],frost:['#488ac2','#abedff'],
  steam:['#abcdcc','#fffce8'],spark:['#734ccd','#ece3ff']};

export function cargoMesh(g,s,material) {
  const water=s.fill==='water', tone=water?'#238bb6':'#c75018', light=water?'#aaf6ff':'#ffd270';
  const {box,gem,part,finish}=craft();
  if(!s.fill) {
    // A quarried block with three chisel scars, an iron sling and moss.
    box('#4a525d',0,.45,0,.96,.84,.96);
    for(let i=-1;i<=1;i++) {
      box(i?'#79889a':'#95a3a7',i*.305,.657,0,.294,.661,.97,0,i*.02);
      box('#434a5b',i*.305,.6,.487,.031,.291,.017,-.28);
      box('#38414e',i*.305,.6,-.487,.03,.291,.017,.31);
      gem('#74863a',i*.29,.982,-.29,.307,.061,.27);
    }
    for(const z of [-.29,.29])box('#2f404c',0,.5,z,1,1,.08);
  } else {
    box('#4a251e',0,.462,0,.92,.9,.92);
    for(let i=-2;i<=2;i++){
      box(i%2?'#a85328':'#b46b38',i*.18,.933,0,.169,.055,.88);
      box(i%2?'#a4532f':'#b76a36',0,.475+i*.154,0,.961,.144,.96);
    }
    for(const y of [.09,.85]){
      box('#44323a',0,y,0,1,.12,1);
      box('#f2b357',0,y+.025,0,1.008,.019,1.008);
    }
    for(const side of [-1,1]) {
      box(tone,0,.486,side*.484,.37,.667,.02);
      box(tone,side*.484,.486,0,.02,.667,.37);
      gem(light,0,.504,side*.501,.26,.39,.074);
      gem(light,side*.501,.504,0,.074,.39,.26);
      for(const x of [-.424,.424])box('#854129',x,.474,side*.48,.092,.625,.043);
    }
    part(new T.CylinderGeometry(.22,.22,.06,8),tone,0,.977,0,1,1,1);
    gem(light,0,1.011,0,.245,.025,.32);
  }
  const dressed=new T.Mesh(finish(),material);
  const base=new T.Mesh(new T.BoxGeometry(),new T.MeshLambertMaterial({color:s.fill?tone:'#717e92'}));
  base.position.y=.5;
  g.add(dressed,base);
  g.scale.set(...s.half.map(v=>v*2));
  base.castShadow=dressed.castShadow=true;
  return (s,styled)=>{
    g.position.fromArray(s.at);g.rotation.y=s.yaw;
    base.visible=!styled;dressed.visible=styled;
  };
}

export function surfaceMesh(g) {
  function plane(geo,order) {
    const m=new T.Mesh(geo.rotateX(-Math.PI/2),new T.MeshBasicMaterial({transparent:true,depthWrite:false,side:T.DoubleSide}));
    m.renderOrder=order;
    g.add(m);
    return m;
  }
  const pool=plane(new T.RingGeometry(0,1,36,5),2),rim=plane(new T.RingGeometry(.953,1,36),3);
  // A low, faceted sheet with hairline fractures. Keep the centre open
  // so small bodies, prints and incoming arrows stay visible from above.
  const fire=craft(),ice=craft(),mist=craft();
  for(let i=0;i<15;i++){
    const a=i*2.4,r=.9*Math.sqrt(i/15),x=r*Math.sin(a),z=r*Math.cos(a);
    const h=.52+.18*(i%5);
    fire.gem('#ff5218',x,h*.36,z,.23,h,.21,.25*Math.sin(i));
    fire.gem('#ffe776',x+.04,h*.31,z+.042,.145,h*.73,.14);
    if(i%2)mist.gem('#ffffff',x,.14+(i%3)*.12,z,.66,.94,.59);
    if(i>6)ice.gem(i%2?'#a4eeff':'#f6ffff',x,.19,z,.19,.33+.09*(i%4),.16,-.49*Math.sin(i));
  }
  for(let i=0;i<6;i++){
    const a=1.047*i;
    // Align the fracture to its sector, with one shorter off-axis branch.
    const crack=(d,len,angle)=>ice.part(new T.BoxGeometry().scale(.032,.023,len).rotateY(angle),
      '#ecffff',d*Math.sin(a),.12,d*Math.cos(a),1,1,1);
    crack(.56,.71,a);crack(.67,.36,a+.84);
  }
  const facets={fire:fire.finish(),ice:ice.finish(),steam:mist.finish()};
  const shards=new T.Mesh(facets.fire,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false}));
  shards.renderOrder=4;
  g.add(shards);
  // A vertical fork of lightning and three grounded branches.
  const fork=craft();
  function segment(a,b) {
    const p=new T.Vector3(...a), q=new T.Vector3(...b), d=q.clone().sub(p);
    const geo=new T.BoxGeometry(.047,d.length(),.047);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()));
    fork.part(geo,'#fbf8ff',...p.lerp(q,.5).toArray(),1,1,1);
  }
  const path=[[.19,4.7,0],[-.235,2.1,.1],[.17,2.42,.04],[0,.16,0]];
  for(let i=1;i<path.length;i++) segment(path[i-1],path[i]);
  for(let i=0;i<5;i++){
    const mid=[Math.sin(i*1.26)*.43,.38,Math.cos(i*1.26)*.43];
    segment(path.at(-1),mid);
    segment(mid,[Math.sin(i*1.26-.35)*.91,.18,Math.cos(i*1.26-.35)*.91]);
  }
  const bolt=new T.Mesh(fork.finish(),new T.MeshBasicMaterial({color:'#f6e8ff'}));
  g.add(bolt);
  let last;
  return (s,clock,painted=false)=>{
    if(last!==s.at){
      last=s.at;
      g.position.fromArray(s.at);g.scale.set(s.r,1,s.r);
      for(const m of [pool,rim]){
        const p=m.geometry.attributes.position;
        for(let i=0;i<p.count;i++){
          const y=s.sample(s.at[0]+p.getX(i)*s.r,s.at[2]+p.getZ(i)*s.r);
          p.setY(i,(y ?? s.at[1])-s.at[1]+.065);
        }
        p.needsUpdate=true;m.geometry.computeBoundingSphere();
      }
    }
    const hot=s.kind==='fire'||s.kind==='blaze', fog=s.kind==='steam', ice=s.kind==='ice'||s.kind==='frost';
    const [fill,edge]=paint[s.kind], fade=Math.min(1,s.left*2);
    const map=painted?stampMap(s.charge?'thunder':s.kind,true):null;
    if(!!map!==!!pool.material.map)pool.material.needsUpdate=true;
    pool.material.map=map;
    pool.material.color.set(painted?'#ffffff':s.charge?'#9a67fb':fill);
    pool.material.opacity=(painted?(fog?.46:.95):fog?.16:ice?.43:hot?.45:.49)*fade;
    rim.visible=!painted;
    rim.material.color.set(s.charge?'#f5e6ff':edge);rim.material.opacity=fade*(.43+.55*s.left/s.life);
    bolt.visible=!!s.charge && s.root!==false;
    if(bolt.visible)bolt.scale.y=Math.min(1,s.charge*4);
    shards.visible=hot||fog||ice;
    if(shards.visible){
      shards.geometry=ice?facets.ice:fog?facets.steam:facets.fire;
      shards.material.opacity=fade*(fog?.36:ice?.85:.93);
      shards.scale.y=ice?1:fog?.96:(s.kind==='blaze'?1.27:.8)+.14*Math.sin(clock*9);
      shards.position.y=fog?.37+Math.sin(clock*2)*.21:.036;
    }
  };
}
