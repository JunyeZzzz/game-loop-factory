import * as T from 'three';
import { craft } from './finery.js';

// Each patch has one static batch. Only the active clue and the revealed
// reward get a moving highlight. Local +z faces the approach to a hide.
export function fieldSign(model, aim = model==='ore') {
  const [kind,part] = model.split('-');
  const { box,gem,petal,finish,part:add } = craft();
  const dark='#443147', pine='#167369', leaf='#65b970', amber='#ffad26', light='#fff2ad',
    plank='#ac6434', rock='#535674', gold='#ffda53', ice='#65ebef', pink='#e35365';
  const ring = (radius,y,color) => add(new T.TorusGeometry(radius,.034,4,24).rotateX(Math.PI/2),color,0,y,0,1,1,1);
  const radial = (color,r,h,w,len,n,offset=0) => {
    for(let i=0;i<n;i++){
      const a=i*2*Math.PI/n+offset;
      add(new T.OctahedronGeometry(.5).rotateX(-.24).rotateY(a),color,
        Math.sin(a)*r,h,Math.cos(a)*r,w,.29,len);
    }
  };
  const sides=[-1,1];
  if (part==='den') {
    if (kind==='bloom') {
      for (let i=0;i<11;i++) {
        const a=i*.389-1.945,x=1.96*Math.sin(a),z=-1.96*Math.cos(a),h=1.1+.34*Math.cos(i*2);
        gem(i%2?pine:leaf,x,.3,z,1.32,h+.75,1.28);
        gem(i%2?pink:amber,x,h,z,.32,.48,.32);
        gem(leaf,x*.84,h-.4,z,.57,1.27,.37,a*.45);
      }
      radial(pine,1,.09,1.04,2.5,9);
      radial('#91c457',.96,.14,.78,1.6,9,.35);
    } else {
      const mine=kind==='ore';
      for(const s of sides){
        if(mine) {
          gem(rock,s*1.57,.3,-.75,1.66,4.26,2.08);
          gem('#484665',s*.92,1.58,-1.4,2.53,2.76,1.73);
          for(let i=0;i<3;i++)gem(i%2?ice:'#597caf',s*(1.23+i*.24),.43,-.1-i*.2,.52,1.45-i*.26,.61,-.26*s);
        } else {
          for(let i=0;i<4;i++)box(i%2?pine:leaf,s*.89,1.35+i*.26,-.58,2.5,.19,2-i*.13,-s*.51);
          box(plank,s*1.42,.34,-.33,.26,.25,1.79);
        }
        box(plank,s*1.12,1.02,-.31,.18,2.38,.19);
        for(const y of [.29,1.97,2.12])box(dark,s*1.12,y,-.31,.21,.065,.215);
        box(plank,s*.89,1.83,-.29,.13,.89,.136,-s*.76);
      }
      box(plank,0,2.26,-.38,2.85,.21,.42);
      box(dark,0,2.04,-.24,.036,.37,.045);
      gem(mine?ice:amber,0,1.86,-.24,.32,.45,.32);
      for(let i=0;i<5;i++)box(i%2?plank:'#734238',0,.056,-.86+i*.34,2.24,.115,.33);
    }
  } else if (part==='prize') {
    ring(1,.18,gold);
    if (kind==='bloom') {
      radial(pink,.49,.39,.66,.91,9);
      radial('#ffc1ae',.3,.51,.51,.74,8);
      for(let i=0;i<5;i++)petal('#be3051',Math.sin(i*2)*.26,.73+i*.032,Math.cos(i*2)*.25,.42,.48,.42);
    } else {
      box(dark,0,.44,0,1.16,.53,.81);
      for(let i=0;i<4;i++)box(plank,0,.27+i*.133,.42,1.1,.102,.04);
      for(const s of sides) {
        box(amber,s*.43,.46,0,.09,.58,.9);
        if(kind==='tracks')box(plank,s*.65,.71,0,.056,1.48,.06,-s*.35);
      }
      for(let i=-1;i<2;i++)gem(kind==='ore'?amber:leaf,i*.25,.78,0,.39,.84-.21*Math.abs(i),.43,-i*.33);
      if(kind==='tracks') {box(light,0,.89,.28,.52,.67,.1,.18);gem(pink,0,.88,.34,.25,.27,.08);}
    }
  } else if(kind==='bloom'){
    ring(1.58,.115,gold);
    radial(pine,.88,.1,.89,2,10);
    radial('#ff7371',.76,.24,.69,1.39,10,.24);
    radial('#ffb09c',.59,.31,.57,1.14,10);
    petal(amber,0,.39,0,1,.52,1);
    for(let i=0;i<7;i++)gem(light,Math.sin(i*.898)*.33,.63,Math.cos(i*.898)*.33,.115,.21,.115);
  } else if(kind==='ore'){
    for (const s of sides){
      gem(rock,s*.59,.28,.01,.92,1.32,1.3);
      gem('#217fa6',s*.64,.89,-.24,.58,2.23,.62,-s*.34);
      gem(ice,s*.76,.61,.24,.31,1.44,.37,-s*.57);
    }
    gem('#703530',0,1.2,0,1.52,2.16,1.51);
    gem(amber,0,1.27,0,1.67,1.89,1.68);
    gem(light,0,1.28,0,1.8,1.38,1.75);
  } else {
    for(let i=-1;i<3;i++){
      const x=i%2===0?.22:-.22, z=i*.77;
      petal(amber,x,.12,z,.29,.14,.44);
      for(let j=-1;j<2;j++)gem(light,x+j*.13,.14,z+.24-.048*Math.abs(j),.126,.15,.19);
    }
  }
  // The target disk belongs to the shooting interaction, even when
  // the course uses a different visual for the clue.
  if (aim && kind!=='ore') gem(gold,0,1.24,0,.49,.76,.44);
  const g=new T.Group();
  g.add(new T.Mesh(finish(),new T.MeshLambertMaterial({vertexColors:true})));
  if(part!=='den'){
    const h=aim ? 1.24 : part ? 1.42 : .71;
    const halo=new T.Mesh(new T.TorusGeometry(aim ? .89 : .29,.05,4,24),
      new T.MeshBasicMaterial({color:light}));
    if (!aim) halo.rotation.x=Math.PI/2;
    g.add(halo); g.userData.pulse={halo,h};
  }
  return g;
}
