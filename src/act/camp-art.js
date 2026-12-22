// Local scenery for the watch. Decorations read the real sockets, rooms,
// elevations and cleared nights. A single vertex-colour batch per landmark.
import * as T from 'three';
import { craft } from './finery.js';
import { createThing, geometryOf } from './made.js';

// One fixed batch and a turret rotating around a common axle. Off-centre
// bow tips must turn with the stock. Flames keep their individual joints.
export function watchTower(parts) {
  const result=createThing(parts.filter(p=>p.role==='flame'));
  for(const aim of [false,true]) {
    const group=parts.filter(p=>p.role!=='flame' && (p.role==='aim')===aim);
    if(!group.length) continue;
    const {part,finish}=craft();
    for(const p of group){
      const g=geometryOf(p);
      if(p.off)g.translate(...p.off);
      if(p.turn)g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...p.turn.map(n=>n*Math.PI/180))));
      part(g,p.color || '#9a8a7a',...p.at,1,1,1);
    }
    const mat=new T.MeshLambertMaterial({vertexColors:true});
    const piece=new T.Mesh(finish(),mat);
    result.mats.push(mat);
    result.root.add(piece);
    if(aim)result.aims.push(piece);
  }
  return result;
}

const timber='#703d38', wood='#a65938', peach='#da884f', brass='#efa648', honey='#ffda78';
const iron='#313445', slate='#40516a', moss='#4b7a58', cloth='#b73941', blue='#137b77', ivory='#ffe8b8';
const pair=[-1,1];
function tools(){
  const c=craft();
  function pillar(col,x,y,z,r,h,top=1,angle=0,tilt=0){
    c.part(new T.CylinderGeometry(top,1,1,7),col,x,y,z,r,h,r,angle,tilt);
  }
  function lamp(x,y,z,s){
    pillar(honey,x,y,z,s*.77,1.67*s);
    for(const k of pair){
      pillar(iron,x,y+s*k*.83,z,s,.26*s);
      pillar(brass,x,y+s*k*.71,z,s,.19*s);
      c.box(wood,x+k*s*.76,y,z,s*.136,1.49*s,.143*s);
    }
    pillar(wood,x,y+s*1.212,z,s, .63*s, .1);
  }
  function cask(x,y,z,s){
    pillar(wood,x,y+s*.53,z,.414*s,s);
    pillar(peach,x,y+s*1.04,z,.362*s,.04*s);
    for(const i of [.129,.858]) pillar(iron,x,y+s*i,z,.441*s,s*.101);
  }
  return {...c,pillar,lamp,cask};
}

export function harvest(form) {
  const {pillar,petal,gem,finish}=tools();
  const berry=form==='berry';
  for(let i=0;i<7;i++){
    const a=i*.898, x=Math.sin(a),z=Math.cos(a);
    petal(berry?(i%2?blue:moss):i%2?slate:iron,x*.251,.087,z*.251,.51,.385,.53);
    if(berry) {
      pillar(wood,x*.16,.357,z*.158,.03,.68,1,-x*.48,z*.5);
      petal(i%2?'#80ba35':'#278753',x*.285,.44,z*.275,.43,.38,.37,-x*.43);
      petal(i%2?'#eb323e':'#fa6c3c',x*.381,.539+(i%3)*.091,z*.356,.184,.217,.188);
      gem(ivory,x*.411,.603+(i%3)*.091,z*.397,.043,.059,.043);
      petal('#acce49',x*.152,.676,z*.149,.24,.339,.14,-x*.91,z*.9);
    } else {
      const h=.42+i%4*.085;
      pillar(i%2?'#ff9540':'#d5722d',x*.232,h*.6,z*.232,.115,h,.961,-x*.44,z*.45);
      pillar(honey,x*.39,h*1.194,z*.39,.116,.221,0,-x*.44,z*.45);
    }
  }
  if (!berry) {
    pillar('#f99832',0,.487,0,.192,.889,.76);
    pillar('#fff3a2',0,1.04,0,.149,.22,0);
  }
  gem('#ffffcf',0,berry?1.026:1.398,0,.113,.238,.114);
  return finish();
}

function coach(canopy=cloth){
  const {part,box,pillar,lamp,cask,gem,finish}=tools();
  box(iron,0,.617,0,1.78,.343,3.12);
  for(const side of pair){
    for(const z of [-1.04,1.04]){
      const x=side*.957;
      part(new T.TorusGeometry(.5,.082,5,14).rotateY(Math.PI/2),timber,x,.55,z,1,1,1);
      for(let i=0;i<6;i++) box(wood,x,.55,z,.076,.99,.064,0,i*.5236);
      part(new T.CylinderGeometry(.133,.133,.275,8).rotateZ(Math.PI/2),brass,x,.55,z,1,1,1);
    }
    for(const z of [-1.431,0,1.431]){
      box(timber,side*.805,1.435,z,.134,1.927,.124);
      box(brass,side*.805,1.964,z,.155,.115,.165);
    }
    for(let i=0;i<4;i++)box(i%2?peach:wood,side*.819,.815+i*.166,0,.099,.15,3);
    for(const y of [.735,1.395,2.263]) box(timber,side*.844,y,0,.149,.103,3.102);
    lamp(side*.779,1.742,1.573,.215);
    box(wood,side*.56,.612,1.851,.135,.111,.846);
  }
  for(let i=0;i<9;i++){
    const z=(i-4)*.374;
    for(const side of pair){
      box(i%2?ivory:canopy,side*.48,2.437,z,1.15,.148,.376,-side*.381);
      box(i%2?ivory:canopy,side*.995,2.143,z,.067,.271,.378);
      gem(i%2?ivory:canopy,side*.995,2.02,z,.069,.31,.377);
    }
  }
  pillar(brass,0,2.672,0,.085,3.427,1,0,Math.PI*.5);
  cask(-.409,.78,1.045,.872);
  for(const z of [-1.04,-.33,.236,1.086])box(z>0?blue:wood,.248,1.043,z,.724,.508,.604);
  cask(1.45,-.08,-.94,1.145);
  return finish();
}

function sign(clr,count=0){
  const {pillar,box,lamp,gem,finish}=tools();
  pillar(iron,0,.118,0,.398,1.123,.769);
  pillar(wood,0,1.836,0,.147,3.316,.827);
  for(const y of [.58,.86,2.81,3.368])pillar(brass,0,y,0,.169,.116);
  pillar(brass,0,3.729,0,.199,.472,0);
  box(timber,-.127,3.203,0,2.043,.132,.142);
  box(wood,.255,2.933,0,.809,.132,.093,.79);
  lamp(.694,2.74,0,.236);
  box(clr,-.642,2.535,0,.752,1.315,.088);
  box(brass,-.641,1.996,0,.751,.061,.095);
  gem(clr,-.642,1.871,0,.749,.748,.089);
  gem(honey,-.642,2.634,0,.482,.73,.123);
  gem(clr,-.642,2.634,0,.27,.425,.128);
  for(let i=0;i<count;i++)gem(ivory,(i-1)*.181-.642,2.182,0,.119,.154,.129);
  return finish();
}

function pass(i){
  const {box,pillar,lamp,gem,finish}=tools();
  const colour=[cloth,blue,'#4652a6','#59853d'][i%4];
  for(const k of pair) {
    const x=3.54*k;
    for(let j=0;j<6;j++)
      box(j%2?slate:iron,x,j*.688-.69,0,1.469-.104*j,.663,1.522-.102*j);
    box(wood,x,3.689,0,.711,3.131,.723);
    for(const y of [2.246,3.955,4.925])box(brass,x,y,0,.841,.182,.884);
    box(timber,2.779*k,3.981,0,.285,2.506,.32,-k*.882);
    box(colour,4.04*k,2.979,.481,.884,2.615,.093);
    gem(ivory,4.04*k,3.494,.49,.712,.894,.151);
    lamp(x,3.611,.764,.463);
    pillar(iron,x,5.682,0,.633,1.682,.014);
  }
  box(wood,0,4.783,0,10.32,.559,.774);
  box(brass,0,4.607,0,10.51,.087,.848);
  box(colour,0,4.671,.673,2.393,1.189,.205);
  for(let j=0;j<=i;j++)gem(honey,(j-i/2)*.488,4.683,.836,.372,.766,.162);
  if(i===2)box(slate,0,5.284,0,10.31,.323,.964);
  if(i===3)for(let j=-6;j<=6;j++)gem(moss,j*.706,5.361,.452,1.43,1.14+Math.cos(j),1.354);
  return finish();
}

function hut(i){
  const {box,cask,lamp,gem,pillar,finish}=tools();
  const shade=i%2?blue:cloth;
  // Keep the walk to the usable provisions clear from the door.
  box(shade,0,.169,-.422,1.87,.019,2.57);
  for(const side of pair) {
    box(brass,side*.835,.18,-.419,.044,.011,2.51);
    box(timber,side*1.89,.97,1.574,.135,1.82,.343);
    box(wood,side*1.938,.662,-1.223,.517,1.29,.82);
    box(timber,side*1.945,1.371,-1.223,.533,.091,.84);
    lamp(side*1.887,1.819,-1.214,.244);
    box(wood,side*1.79,1.995,-2.13,.109,.322,.449);
    lamp(side*1.79,1.547,-2.309,.224);
  }
  for(let j=0;j<3;j++){
    const y=.425+j*.551;
    box(wood,0,y,1.55,3.696,.087,.498);
    for(let k=-4;k<=4;k++) {
      const x=k*.385;
      if((k+j+i)%3) {
        const c=[blue,'#cb3646','#7257c2'][Math.abs(k+j+i)%3];
        pillar(c,x,y+.19,1.542,.124,.266,.83);
        pillar(brass,x,y+.341,1.542,.067,.081);
      } else gem(honey,x,y+.232,1.48,.268,.42,.245);
    }
  }
  cask(-1.683,.094,.114,1.132);
  cask(1.756,.094,.441,.846);
  return finish();
}

function canopy(i) {
  const {box,gem,finish}=tools(), shade=i%2?blue:cloth;
  for(let j=-3;j<=3;j++){
    const col=j%2?ivory:shade;
    box(col,j*.43,2.611,-2.259,.431,.132,.849,0,-.33);
    gem(col,j*.43,2.419,-2.639,.434,.49,.103);
  }
  return finish();
}

function vein(height){
  const {pillar,gem,finish}=tools();
  const dark='#564573', violet='#995bd9', light='#ddacff';
  pillar(violet,0,height*.443,0,.652,height*.911,.848);
  pillar(light,0,height-.111,0,.551,.443,.02);
  for(let i=0;i<11;i++){
    const t=i*.571, x=Math.sin(t),z=Math.cos(t);
    const h=.46+i%4*.315;
    gem(i%2?dark:slate,x*.641,.058,z*.635,1.339,.814+i%3*.212,1.375);
    pillar(i%3===2?'#4390bf':violet,x*.701,h*.556,z*.745,.231,h,.713,-x*.321,z*.348);
    pillar(i%3===2?'#adf8ff':light,x*.894,h*1.043+.095,z*.95,.17,.354,0,-x*.321,z*.348);
  }
  return finish();
}

export function campArt(entry,level,art) {
  const material=new T.MeshLambertMaterial({vertexColors:true});
  // The level stores the bottom of a solid at at[1], not its centre.
  const groups=[], solids=new Map(level.solids.map(s=>[s.id,s]));
  function site(at,angle,range,bake,clearance=0,awning=null) {
    groups.push({at,angle,range,bake,clearance,awning,mesh:null,idle:0});
  }
  for(const id of art.crystals || []){
    const p=solids.get(id);
    if(p?.shape!=='box')continue;
    entry.replacements.add(p);
    site(p.at,p.yaw,75,()=>vein(2*p.half[1]));
  }
  for(const key of [art.freight,art.reunion]){
    const cart=solids.get(key);
    if(!cart) continue;
    entry.replacements.add(cart);
    site(cart.at,cart.yaw,68,()=>coach(key===art.reunion?blue:cloth));
  }
  for(const [i,key] of (art.cabins || []).entries()){
    const r=level.rooms.find(r=>r.id===key);
    if(r){
      site(r.at,r.yaw*Math.PI/180,30,()=>hut(i));
      site(r.at,r.yaw*Math.PI/180,42,()=>canopy(i),0,r.id);
    }
  }
  for(const [i,id] of (art.passages || []).entries()){
    const gate=level.spots.find(p=>p.id===id);
    if(gate)site(gate.at,Math.atan2(-gate.at[0],-gate.at[2]),83,()=>pass(i));
  }
  for(const [i,[x,z,angle]] of (art.signals || []).entries()){
    site([x,level.groundAt(x,z)??0,z],angle,54,()=>sign(i%2?cloth:blue,Math.min(level.cycle,3)),1.42);
  }
  // Keep the skyline. Small interiors drop out first. Hysteresis prevents
  // a camera at the edge of a district from repeatedly baking its meshes.
  const sparks=level.line?.guard && embers(entry,level);
  const town=level.spots.find(p=>p.ride?.returnFocus)?.ride;
  return (eye,dt,feet,top,reduced,room)=>{
    if(sparks) sparks(eye,reduced ? 0 : dt);
    const away=town && Math.hypot(feet[0]-town.to[0],feet[2]-town.to[2])<town.mapRadius;
    const dx=feet[0]-eye.x, dz=feet[2]-eye.z;
    const length=dx*dx+dz*dz;
    for(const s of groups){
      const d=Math.hypot(eye.x-s.at[0],eye.z-s.at[2]);
      const near=!away && d<s.range+(s.mesh?.visible?5:0);
      if(near&&!s.mesh){
        const mesh=s.mesh=new T.Mesh(s.bake(),material);
        mesh.position.fromArray(s.at);
        mesh.rotation.y=s.angle || 0;
        mesh.receiveShadow=true; mesh.castShadow=true;
        entry.root.add(mesh);
      }
      if(!s.mesh)continue;
      let blocked=false;
      if(near && s.clearance && !top && length>.01){
        const x=s.at[0]-eye.x,z=s.at[2]-eye.z;
        const t=(x*dx+z*dz)/length;
        blocked=t>0 && t<1 && Math.hypot(x-dx*t,z-dz*t)<s.clearance;
      }
      s.mesh.visible=near && !blocked && (!s.awning || s.awning!==room);
      if(near)s.idle=0;
      else if((s.idle+=dt)>15 && (away || d>s.range+12)){
        entry.root.remove(s.mesh);
        s.mesh.geometry.dispose();
        s.mesh=null;
      }
    }
  };
}

// The colour and silhouette of a loose drop distinguish it from a growing
// deposit. Only the prop revolves. Its little pool of light stays put.
export function spoils(kind){
  const {box,gem,pillar,petal,finish}=tools();
  if(kind==='gear'){
    box(ivory,0,.11,0,.105,.459,.078,.66);
    gem(honey,-.191,.37,0,.126,.237,.104,.653);
    box(timber,.216,-.19,0,.078,.247,.091,.654);
    box(brass,.125,-.069,0,.4,.071,.115,.654);
  } else if(kind==='consumable'){
    pillar(cloth,0,0,0,.172,.248,.947);
    pillar(ivory,0,.138,0,.153,.094,.56);
    pillar(timber,0,.215,0,.075,.099);
    box(honey,0,.01,.16,.174,.047,.011);
    box(honey,0,.01,.16,.047,.174,.011);
  } else {
    petal(blue,0,0,0,.409,.421,.398);
    pillar(brass,0,.149,0,.127,.063);
    pillar(blue,0,.236,0,.107,.101,1.47);
    for(const s of pair)gem(honey,0,-.016,s*.195,.134,.23,.057);
  }
  return finish();
}
function embers(entry,level){
  const [x,z]=level.line.guard.at;
  const n=36,pos=new Float32Array(n*3);
  const attr=new T.BufferAttribute(pos,3);
  const geo=new T.BufferGeometry().setAttribute('position',attr);
  const motes=new T.Points(geo,new T.PointsMaterial({size:.052,color:'#ffbe51',transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
  motes.position.set(x,level.groundAt(x,z)??0,z);
  geo.boundingSphere=new T.Sphere(new T.Vector3(0,2.55,0),2.7);
  entry.root.add(motes);
  let t=0;
  return (eye,dt)=>{
    motes.visible=Math.hypot(eye.x-x,eye.z-z)<29;
    if(dt<=0)motes.visible=false;
    if(!motes.visible)return;
    t+=dt;
    for(let i=0;i<n;i++){
      const a=(i*.7623+t*(.45+i%6*.034))%1;
      const r=.388+.504*a;
      attr.setXYZ(i,Math.cos(i*2+t+a)*r,1.264+3.067*a,Math.sin(i*5-t*1.21+a)*r);
    }
    attr.needsUpdate=true;
  };
}

// A ring of shield plates, open at the top and between the plates, keeps
// the king's silhouette visible. A real break opens it out and drops it.
export function arrowWard(scene, height) {
  const {part,gem,finish}=tools();
  const dark='#285068', edge='#ffd27a', glow='#81f9fc';
  for(let i=0;i<8;i++) {
    const a=i*Math.PI/4, x=Math.sin(a), z=Math.cos(a);
    const tile=(col,y,w,h,r)=>part(new T.BoxGeometry(w,h,.065).rotateY(a),col,x*r,y,z*r,1,1,1);
    tile(dark,0,.57,.62,1.08);
    tile(edge,.31,.61,.07,1.08);
    tile(edge,-.31,.61,.07,1.08);
    tile(glow,.2,.58,.04,1.13);
    gem(edge,x*1.14,0,z*1.14,.285,.418,.285);
    gem(glow,x*1.20,0,z*1.20,.2,.29,.2);
  }
  const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.93,depthWrite:false});
  const mesh=new T.Mesh(finish(),mat);
  mesh.visible=false;
  scene.add(mesh);
  let wasUp=false, release=0;
  return (root,active,dt,reduced)=>{
    if(active) release=0;
    else if(wasUp && !reduced) release=.32;
    wasUp=active;
    release=Math.max(0,release-dt);
    mesh.visible=root.visible && (active || release>0);
    if(!mesh.visible)return;
    const t=active?0:1-release/.32;
    const r=height*.76;
    mesh.position.copy(root.position);
    mesh.position.y+=height*(.5-.22*t*t);
    if(!reduced)mesh.rotation.y+=dt*.85;
    mesh.scale.set(r*(1+t*.6),r*(1-t*.6),r*(1+t*.6));
    mat.opacity=.93*(1-t);
  };
}
