// Costumes for the marching bodies. Every rigid joint has one shared,
// vertex-coloured surface. The fighter, not the costume, owns every timer.
import * as T from 'three';
import {craft} from './finery.js';
const iron='#292c44',steel='#586581',edge='#a5bbca',bright='#ffdfa0',gold='#e59945',
  wine='#79233b',red='#d54436',cream='#fff2cd',black='#211a30',oak='#7e4233',
  leather='#492a31',ruby='#ff542c',sides=[-1,1],pi=Math.PI;
const stock=new Map();
function mount(parent,key,mat,draw,x=0,y=0,z=0) {
  if(!stock.has(key)) {
    const c=craft();
    c.ring=(color,x,y,z,r,t,roll=0,tilt=0)=>c.part(new T.TorusGeometry(r,t,5,16),color,x,y,z,1,1,1,roll,tilt);
    c.cone=(color,x,y,z,w,h,d,roll=0,tilt=0)=>c.part(new T.ConeGeometry(.5,1,7),color,x,y,z,w,h,d,roll,tilt);
    c.drum=(color,x,y,z,w,h,d,roll=0,tilt=0)=>c.part(new T.CylinderGeometry(.44,.5,1,10),color,x,y,z,w,h,d,roll,tilt);
    draw(c);
    stock.set(key,c.finish());
  }
  const mesh=new T.Mesh(stock.get(key),mat);
  mesh.position.set(x,y,z);parent.add(mesh);
  return mesh;
}
function emblem(c,x,y,z,k) {
  c.gem(gold,x,y,z,.28*k,.57*k,.095*k);
  c.gem(cream,x,y+.034*k,z+.03*k,.128*k,.3*k,.08*k);
  for(const s of sides){
    c.gem(gold,x+s*.16*k,y+.05*k,z,.102*k,.4*k,.072*k,-s*.88);
    c.gem(bright,x+s*.215*k,y+.18*k,z,.089*k,.23*k,.06*k,-s*.96);
  }
}
function cuirass(c,id,offset) {
  const crown=id==='king',leader=id==='standard'||crown, heavy=id==='pavise'||crown,
    chest=heavy?.79:.636,trim=leader?gold:edge,mail=leader?wine:steel;
  const y=offset;
  // Overlapping tassets, studded sword belt and gorget.
  c.drum(iron,0,y+.94,0,chest*.96,.54,.54);
  for(let i=0;i<3;i++)c.drum(i%2?iron:mail,0,y+.717+i*.09,0,chest*(1.14-.074*i),.142,.608-i*.027);
  c.box(red,0,y+.8,.271,.232,.35,.067);
  c.gem(bright,0,y+.735,.317,.084,.139,.032);
  c.drum(leather,0,y+.989,0,chest,.158,.582);
  c.box(trim,0,y+.98,.305,.178,.134,.054);
  c.box(leather,0,y+.98,.338,.112,.067,.027);
  c.drum(iron,0,y+1.254,0,chest,.46,.58,pi);
  c.petal(mail,0,y+1.286,.035,chest*1.09,.443,.618);
  for(const s of sides) {
    c.box(trim,s*.143,y+1.186,.319,.312,.045,.042,s*.37);
    c.drum(iron,s*chest*.609,y+1.129,.027,.257,.435,.278,-s*.132,-.24);
    c.petal(leather,s*chest*.655,y+.94,.118,.237,.284,.254);
    for(let i=0;i<3;i++) {
      const x=s*(chest*.55+i*.041);
      c.drum(i===1?trim:mail,x,y+1.45-i*.082,0,(heavy?.486:.382)-i*.024,.153,.504-i*.034,s*.28);
    }
    c.gem(trim,s*chest*.63,y+1.417,.238,.094,.102,.051);
    c.gem(wine,s*.17,y+1.04,-.324,.582,1.23,.189,s*.104,.24);
    if(heavy)c.cone(gold,s*chest*.72,y+1.571,-.06,.159,.353,.149,-s*.36,-.19);
  }
  c.gem(trim,0,y+1.315,.358,.179,.224,.054);
  c.gem(red,0,y+1.315,.382,.092,.115,.032);
  c.drum(wine,0,y+1.473,0,.64,.16,.601);
  c.drum(red,0,y+1.524,0,.61,.093,.598);
  // Closed greathelm, slit visor, nasal ridge and cheek plates.
  const top=y+1.74;
  c.petal(black,0,top,0,.557,.539,.523);
  c.petal(leader?iron:steel,0,top+.084,-.019,.6,.486,.584);
  c.drum(trim,0,top+.069,.003,.634,.068,.644);
  c.box(black,0,top-.009,.245,.427,.136,.085);
  for(const s of sides){
    c.box(bright,s*.116,top-.007,.291,.132,.037,.027,s*.124);
    c.gem(mail,s*.203,top-.086,.134,.205,.375,.291,s*.304);
    c.drum(trim,s*.283,top-.007,.003,.106,.066,.106,pi/2);
    c.gem(trim,s*.134,top+.06,.287,.302,.081,.061,s*.212);
    if(crown)c.cone(gold,s*.207,top+.264,.019,.177,.529,.165,-s*.47);
  }
  c.gem(trim,0,top-.013,.293,.081,.302,.089);
  c.gem(iron,0,top-.13,.205,.307,.235,.201);
  if(id==='shooter') {
    c.cone(wine,0,top+.222,-.01,.984,.301,.984);
    c.drum(gold,0,top+.095,0,.96,.047,.96);
  }else{
    c.gem(trim,0,top+.269,.025,.163,.133,.22);
    for(let i=0;i<(leader?5:3);i++)c.petal(i===0?ruby:red,0,top+.342-.012*i*i,-.073-i*.111,
      .137,leader?.325:.215,.364,0,-.45-.38*i);
  }
  if(leader){
    c.box(gold,.337,y+1.039,.27,.081,.227,.089);
    c.gem(edge,.485,y+.916,.676,.171,.178,1.04,0,.15);
    c.box(gold,.473,y+.986,.26,.363,.112,.069);
  }
}
function boot(c) {
  c.drum(iron,0,-.19,0,.271,.361,.283);
  c.drum(steel,0,-.39,0,.267,.305,.28);
  c.drum(edge,0,-.286,0,.276,.043,.285);
  c.gem(steel,0,-.274,.134,.257,.249,.125);
  c.box(black,0,-.568,.064,.25,.166,.389);
  c.petal(iron,0,-.49,.129,.242,.197,.296);
}
function standard(c) {
  c.drum(oak,0,0,0,.062,2.62,.062);
  c.cone(bright,0,1.404,0,.148,.38,.148);
  c.box(gold,0,1.18,0,.88,.064,.077);
  for(let i=0;i<7;i++){
    const x=(i-3)*.093,h=.765-.104*Math.abs(i-3);
    c.box(i%2?red:'#bf3036',x,1.17-h/2,0,.096,h,.054);
    c.box(gold,x,1.19-h,.012,.097,.05,.066);
  }
  emblem(c,0,.859,.038,.828);
  for(const s of sides)c.gem(bright,s*.43,1.184,0,.102,.144,.092);
}
function pavise(c) {
  // Tapered shield with a folded steel rim and raised insignia.
  for(let i=-4;i<=4;i++) {
    const d=Math.abs(i),z=-.014*d*d,h=1.49-.093*d;
    c.box(iron,i*.119,.009,z,.128,h,.168);
    c.box(d===4?gold:wine,i*.119,.025,z+.093,.123,h-.119,.066);
    for(const s of sides)c.box(edge,i*.119,.005+s*h*.487,z+.083,.138,.074,.079);
  }
  c.box(gold,0,0,.147,.05,1.31,.065);
  c.gem(iron,0,.082,.166,.9,.96,.138);
  emblem(c,0,.07,.25,1.08);
  for(const s of sides)for(const y of [-.381,0,.381])c.petal(bright,s*.473,y,-.081,.075,.074,.083);
}
function pole(c,axe) {
  c.drum(oak,0,0,0,.086,axe?1.4:3.5,.086);
  for(const y of (axe?[.344,.603,-.647]:[1.623,.32,-1.6]))c.drum(gold,0,y,0,.115,.084,.115);
  if(axe) {
    c.box(iron,.127,.496,0,.473,.224,.112);
    c.gem(steel,.311,.48,0,.42,.612,.202);
    c.box(edge,.461,.48,0,.106,.464,.094);
    c.cone(edge,0,.785,0,.152,.307,.133);
  }else{
    c.gem(edge,0,1.875,0,.206,.815,.196);
    c.gem(cream,0,1.884,.065,.076,.705,.069);
    c.gem(red,.033,1.121,-.069,.179,.802,.114,.169);
  }
}
function bow(c,big){
  const w=big?1:.485;
  c.box(oak,0,0,0,.219*w,.227*w,2.28*w);
  c.box(gold,0,.095*w,0,.128*w,.065*w,2.21*w);
  for(const s of sides) {
    c.box(iron,s*.466*w,.003,.47*w,.987*w,.176*w,.24*w);
    c.box(gold,s*.573*w,.102*w,.47*w,.167*w,.075*w,.272*w);
    c.box(steel,s*1.072*w,0,.313*w,.345*w,.144*w,.222*w);
    c.box(gold,s*1.224*w,0,.135*w,.119*w,.122*w,.32*w);
    const line=new T.BoxGeometry(1.45*w,.029*w,.029*w).rotateY(-s*.565);
    c.part(line,cream,s*.61*w,.108*w,-.361*w,1,1,1);
  }
  c.box(black,0,.186*w,.163*w,.09*w,.104*w,1.948*w);
  c.gem(bright,0,.186*w,1.242*w,.25*w,.205*w,.517*w);
  for(const s of sides)c.gem(red,s*.067*w,.178*w,-.736*w,.134*w,.158*w,.526*w);
}
function cart(c) {
  c.box(iron,0,.486,0,1.75,.193,.244);
  for(const s of sides){
    c.box(oak,s*.404,.738,0,.208,.289,1.98);
    c.box(gold,s*.409,.766,.79,.246,.333,.115);
    c.box(wine,s*.39,.81,-.381,.365,.422,.806);
    for(let i=0;i<3;i++)c.box(gold,s*.576,.829,-.69+i*.27,.04,.124,.112);
    c.box(iron,s*.292,1.005,.079,.149,.62,.27,s*.23);
  }
  for(const z of [-.812,.24,.677])c.box(leather,0,.703,z,1.22,.174,.178);
  c.drum(iron,0,1.183,0,.92,.266,.876);
  c.drum(gold,0,1.247,0,.967,.052,.902);
  // A kneeling gunner tends the winch from behind the arm.
  c.petal(wine,0,1.041,-1.134,.69,.796,.516);
  c.drum(gold,0,1.279,-1.141,.522,.089,.55);
  c.petal(black,0,1.469,-1.142,.474,.449,.474);
  c.petal(steel,0,1.58,-1.156,.583,.384,.596);
  c.drum(gold,0,1.519,-1.141,.582,.052,.593);
  c.gem(red,0,1.779,-1.193,.134,.294,.359,0,-.473);
  for(const s of sides){
    c.petal(iron,s*.365,1.181,-1.051,.266,.391,.413);
    c.box(leather,s*.416,1.072,-.918,.169,.172,.438,0,-.216);
    c.box(bright,s*.091,1.464,-.916,.127,.044,.042);
  }
  // Rear windlass, bound bolts and ratchet.
  c.drum(steel,0,1.014,-.812,.187,1.29,.188,pi/2);
  for(let i=-2;i<=2;i++)c.drum(cream,i*.079,1.014,-.812,.229,.042,.229,pi/2);
  for(const s of sides){
    c.box(gold,s*.609,1.064,-.814,.083,.448,.082);
    c.gem(ruby,s*.543,.917,.99,.183,.261,.142);
  }
}
function wheel(c) {
  c.ring(iron,0,0,0,.446,.078);
  c.ring(gold,0,0,.047,.421,.031);
  c.drum(leather,0,0,0,.312,.221,.312,0,pi/2);
  c.drum(gold,0,0,.104,.176,.115,.176,0,pi/2);
  for(let i=0;i<4;i++)c.box(oak,0,0,0,.09,.878,.074,i*pi/4);
}
function horse(c){
  const coat='#63333a';
  c.petal(coat,0,1.011,0,.884,.831,1.942);
  c.petal(wine,0,1.163,-.103,.946,.691,1.462);
  c.petal(iron,0,1.312,-.096,.719,.523,.91);
  c.petal(coat,0,1.42,.698,.601,1.186,.688,0,.479);
  c.petal(black,0,1.56,.553,.324,1.097,.53,0,.513);
  c.petal(coat,0,1.78,1.017,.56,.611,.828,0,.395);
  c.petal(black,0,1.6,1.343,.43,.368,.457);
  c.petal(iron,0,1.928,1.091,.613,.436,.683,0,.341);
  c.gem(gold,0,1.948,1.304,.221,.486,.231,0,-.56);
  c.gem(red,0,2.18,.933,.149,.547,.276,0,-.436);
  c.petal(black,0,.934,-1.046,.264,1.035,.381,0,.496);
  for(const s of sides){
    c.cone(coat,s*.187,2.076,.844,.157,.373,.128,-s*.24);
    c.petal(black,s*.25,1.809,1.184,.087,.114,.105);
    c.petal(bright,s*.27,1.828,1.207,.043,.056,.041);
    c.petal(iron,s*.293,1.193,.594,.383,.621,.576,0,.428);
    c.gem(gold,s*.433,1.229,.616,.174,.458,.272);
    c.box(gold,s*.436,1.002,-.123,.052,.08,1.292);
    c.box(leather,s*.305,1.594,.821,.037,.038,1.14,0,.107);
    c.box(iron,s*.434,1.253,-.077,.196,.507,.289,0,-.231);
    c.box(black,s*.437,1.007,.038,.198,.164,.433);
  }
}
function fetlock(c){
  c.petal('#63333a',0,-.154,0,.285,.484,.35);
  c.drum(iron,0,-.453,0,.202,.447,.202,0,.088);
  c.drum(gold,0,-.479,0,.211,.088,.211);
  c.drum(black,0,-.724,.014,.245,.186,.273);
}

function uniform(actor) {
  const {body,m}=actor, id=body.uniform;
  const mat=new T.MeshLambertMaterial({vertexColors:true});
  m.rig.mats.push(mat);
  const leader=id==='king'||id==='standard', mounted=id==='lancer', engine=id==='engine';
  const root=m.rig.lift;
  const rig=mount(root,id+'/coat',mat,c=>{
    if(engine)return cart(c);
    if(mounted)horse(c);
    cuirass(c,id,mounted?.708:0);
  });
  const limbs=[];
  for(const sign of sides) {
    if(engine) {
      const rim=mount(root,'wheel',mat,wheel,.696*sign,.513,0);
      rim.rotation.y=sign*pi/2;
      limbs.push(rim);
    }else if(mounted) {
      for(const z of [.55,-.574]) limbs.push(mount(root,'steed',mat,fetlock,.247*sign,.826,z));
    }else limbs.push(mount(root,'boot',mat,boot,sign*.194,.654,0));
  }
  const tool=mount(rig,id+'/hand',mat,c=>{
    if(leader)standard(c);
    else if(id==='pavise')pavise(c);
    else if(mounted || id==='sapper')pole(c,!mounted);
    else bow(c,engine);
  });
  if(leader)tool.position.set(-.552,1.472,-.138);
  else if(mounted)tool.position.set(.564,1.756,.586);
  else if(id==='pavise')tool.position.set(0,.931,.584);
  else if(engine)tool.position.set(0,1.337,0);
  else if(id==='shooter')tool.position.set(0,1.286,.606);
  else tool.position.set(.551,1.022,.329);
  let t=0,travel=0,bite=0,kick=0,draw=0;
  return (dt,reduced)=>{
    const f=actor.f, v=f.ch.anim.speed || 0, moving=Math.min(1,v/2.4);
    if(f.freeze || f.hp<=0)dt=0;
    t+=dt;travel+=v*dt;
    const phase=travel*(mounted?2.96:4.3);
    const load=f.siegeDraw || 0;
    if((draw>.7 && load<.05) || (bite>.87 && f.gnawT<bite))kick=.19;
    kick=Math.max(0,kick-dt);bite=f.gnawT;draw=load;
    const hit=Math.sin(kick/.19*pi), wind=Math.max(0,(bite-.55)*2.22);
    rig.position.y=engine || reduced?0:.027*Math.sin(3.2*t)+.059*moving*Math.abs(Math.sin(phase));
    rig.rotation.x=engine?0:wind*-.181+hit*.297+(f.charge?.t>0?.125:0);
    for(const [i,l] of limbs.entries()){
      if(engine)l.rotation.z=-Math.sign(l.position.x)*travel/.515;
      else {
        const a=phase+(mounted?[0,pi,.57+pi,.57][i]:i*pi);
        l.rotation.x=Math.sin(a)*moving*(mounted?.705:.613);
        l.position.y=(mounted?.826:.654)+Math.max(0,Math.cos(a))*.103*moving;
      }
    }
    if(leader) {
      tool.rotation.z=(f.inspired?.124:.287)+.046*Math.sin(t*3);
      tool.rotation.x=-.142-.108*moving;
      tool.position.y=1.432+(f.inspired?.295:0);
      if(!actor.hitT)mat.emissive.setHex(f.inspired?0x692e0a:0);
    }else if(id==='pavise'){
      const lowered=f.shieldT>0 || f.act?.kind==='stagger';
      tool.rotation.z=lowered?-.901:.029*Math.sin(t*3);
      tool.position.x=lowered?-.502:0;tool.position.y=lowered?.589:.931;
    }else if(mounted){
      const target=f.charge?pi/2:.478;
      tool.rotation.x+=(target-tool.rotation.x)*Math.min(1,dt*9);
    }else if(id==='sapper')tool.rotation.x=.457-wind*.618+hit*1.28+(f.act?.kind==='swing'?.85:0);
    else {
      tool.rotation.x=-.082-load*.176-hit*.081;
      tool.position.z=(engine?0:.606)-.167*load-.25*hit;
    }
  };
}

// One dyeable coat with separate irises, guard hairs and markings. The
// moving head, paired legs and tail also appear in collection portraits.
const species={
  sprout:['#3c9770','#b4df65','#19665d','#fff2c7'],
  hart:['#624382','#c4a6ff','#382e61','#f1e8ff'],
  cairn:['#b36342','#ffb24e','#6f3433','#ffe1b5'],
  vixen:['#72bde6','#afedff','#326aab','#fff8ea']
};
function familiar(actor) {
  const {m,body}=actor,k=body.familiar, [base,tip,dark,light]=species[k];
  const hart=k==='hart',fox=k==='vixen',rock=k==='cairn',leaf=k==='sprout',air=leaf||hart;
  const paint=new T.MeshLambertMaterial({vertexColors:true});
  const fur=new T.MeshLambertMaterial({vertexColors:true,color:base});
  m.rig.mats.push(paint,fur);
  const root=m.rig.lift;
  const piece=(socket,name,draw,x=0,y=0,z=0,dye=false)=>mount(socket,k+'/'+name,dye?fur:paint,draw,x,y,z);
  const trunk=piece(root,'fur',c=>{
    c.petal('#ffffff',0,0,0,rock?.853:.658,rock?.712:.631,rock?1.076:.955);
    c.petal('#ffffff',0,.089,.193,.58,hart?.87:.616,.536,0,.25);
  },0,rock?.497:.536,-.105,true);
  piece(trunk,'collar',c=>{
    c.petal(light,0,-.094,.145,.533,.516,.725);
    c.petal(light,0,.051,.324,.561,.498,.424);
    for(const s of sides){
      for(let i=0;i<3;i++)c.gem(i===0?light:tip,s*(.132+.058*i),-.062+i*.067,.33-i*.073,
        .205,.349,.212,s*(.297+i*.18),-.164);
      if(rock)for(let i=0;i<3;i++) {
        const z=.073-i*.199;
        c.petal(i===1?'#83413b':dark,s*.257,.179,z,.49,.396,.392,-s*.33);
        c.gem('#cc7844',s*.267,.312,z,.408,.321,.39,-s*.332);
        c.gem(gold,s*.304,.416,z,.183,.218,.254,-s*.321);
      }
      if(hart)for(let i=0;i<4;i++)c.petal(light,s*.296,.082,-.096-i*.071,.069,.075,.067);
    }
    c.drum(leaf?wine:dark,0,.066,.274,.637,.119,.476,0,-.118);
    c.gem(gold,0,-.029,.526,.214,.263,.096);
    c.gem(leaf?ruby:tip,0,-.022,.567,.114,.154,.065);
  });
  const head=piece(trunk,'head',c=>{
    c.petal('#ffffff',0,0,0,hart?.573:.724,hart?.632:.638,.635);
    for(const s of sides){
      if(leaf){
        c.petal('#ffffff',s*.242,.312,-.049,.238,.552,.157,-s*.829,-.486);
      }else if(rock)c.petal('#ffffff',s*.299,.174,-.019,.259,.239,.234);
      else c.cone('#ffffff',s*.252,.313,-.058,.318,hart?.455:.571,.227,-s*(hart?.973:.385),-.123);
      if(fox)c.gem('#ffffff',s*.304,-.057,.043,.354,.272,.324,s*.287);
    }
  },0,hart?.334:rock?.162:.236,.396,true);
  piece(head,'mask',c=>{
    const w=hart?.132:.166;
    c.petal(light,0,-.112,.109,hart?.407:.619,.352,.443);
    c.petal(light,0,-.079,.286,hart?.239:.297,.223,hart?.35:.237);
    for(const s of sides) {
      c.petal(light,s*w,.009,.196,.234,.249,.177,-s*.257);
      c.petal(dark,s*w,.023,.264,.162,.197,.101,-s*.165);
      c.petal(black,s*w,.021,.278,.135,.164,.099,-s*.122);
      c.petal(rock?gold:tip,s*w,-.014,.323,.081,.05,.025,-s*.168);
      c.petal('#ffffff',s*w-.021,.062,.317,.057,.061,.039);
      c.petal('#f08c79',s*(w+.062),-.066,.254,.096,.044,.046,-s*.182);
      c.gem(light,s*w,.156,.237,.106,.057,.073,-s*.329);
      if(leaf)c.petal(tip,s*.269,.337,.007,.141,.411,.115,-s*.83,-.356);
      else if(rock){
        c.petal(dark,s*.319,.177,.072,.169,.146,.095);
        c.cone(bright,s*.194,.271,-.048,.148,.375,.147,-s*.263,-.392);
      }else c.cone(fox?'#f592ab':tip,s*.26,.328,.006,.178,hart?.283:.37,.14,-s*(hart?.973:.385),-.085);
      if(hart){
        c.drum(gold,s*.21,.405,-.113,.079,.579,.082,-s*.258,-.323);
        c.drum(bright,s*.319,.521,-.196,.058,.303,.065,-s*.755,-.326);
        c.cone(bright,s*.178,.49,-.142,.091,.286,.084,s*.395,-.197);
        c.gem(tip,s*.286,.71,-.212,.116,.164,.126,-s*.277);
      }
      if(fox || hart)c.gem(light,s*(w+.103),-.046,.131,.286,.161,.182,s*.365);
    }
    c.petal(black,0,-.061,hart?.457:.397,.107,.068,.061);
    c.gem(leaf?bright:tip,0,.184,.271,.113,.178,.037);
    if(leaf){
      for(let i=0;i<5;i++)c.petal(i%2?'#f56953':'#ea4d50',Math.cos(i*1.257)*.116,.314+Math.sin(i*1.257)*.111,.136,.177,.186,.113);
      c.petal(bright,0,.321,.204,.136,.134,.109);
    }
  });
  const tail=piece(trunk,'tail',c=>{
    for(const s of (fox?[-1,0,1]:[0])){
      const x=s*.173;
      c.petal(dark,x,.102,-.232,rock?.21:.272,.275,.637,s*.323,.457);
      c.petal(tip,x*1.62,.213,-.385,.265,.28,.513,s*.241,.668);
      c.gem(light,x*1.82,.329,-.481,.221,.236,.479,s*.283,.986);
    }
  },0,.025,-.373);
  const feet=[],wings=[];
  for(const s of sides){
    for(const z of [-.26,.23])feet.push(piece(trunk,'paw',c=>{
      c.petal(dark,0,-.085,0,.182,air?.246:.337,.198);
      c.petal(light,0,air?-.172:-.232,.041,.201,.156,.239);
      if(!air)for(const side of sides)c.gem(dark,side*.047,-.235,.15,.052,.054,.093);
    },s*(rock?.249:.175),-.197,z));
    if(air)wings.push(piece(trunk,'wing'+s,c=>{
      for(let i=0;i<4;i++){
        const n=1-i*.15;
        c.petal([tip,light,dark,tip][i],s*(.338*n),.034,-i*.123,.963*n,.124,.235,s*(.374-i*.144),-.321);
      }
      c.petal(gold,s*.096,.025,0,.283,.152,.271);
    },s*.211,.174,-.046));
  }
  let t=0,stride=0;
  return (dt,reduced)=>{
    const f=actor.f;
    if(f.freeze || f.hp<=0)dt=0;
    t+=dt;
    const speed=f.ch.anim.speed || 0,walk=Math.min(1,speed/2.1);
    stride+=dt*speed*3.85;
    const beat=Math.sin(t*3.5);
    trunk.position.y=(rock?.497:.536)+(reduced?0:beat*.018+walk*Math.abs(Math.sin(stride))*.052);
    trunk.rotation.x=f.dazed?.196:-.073*walk;
    head.rotation.x=f.dazed?.486:.067*beat;
    head.rotation.z=walk<.2 && !reduced?.103*Math.sin(t*1.9):0;
    tail.rotation.y=.374*Math.sin(t*4.21);
    tail.rotation.x=.153*beat;
    feet.forEach((foot,i)=>{
      foot.rotation.x=air?.298+beat*.113:Math.sin(stride+(i===1||i===2?pi:0))*.651*walk;
    });
    wings.forEach((wing,i)=>wing.rotation.z=sides[i]*(.27+.463*Math.sin(t*(reduced?3:10))));
  };
}

export const dressedBody=body=>!!(body.uniform || species[body.familiar]);
export const dressBody=actor=>actor.body.uniform ? uniform(actor) : familiar(actor);
