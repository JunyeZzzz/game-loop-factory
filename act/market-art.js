// Hand-authored dressing for the marketSquare reference, in its local metres.
// Never add colliders or change the room, stock, occupants or interaction reach.
import * as T from 'three';
import { craft, dressPart } from './finery.js';
import { lookOf, looksOf } from './looks.js';

const gold='#ffbd59', cream='#ffecb5', timber='#512937', cedar='#984c36', iron='#25314b';
const houses = {
  ranger: ['#147862','#49b088'],
  keeper: ['#b83554','#fa785c'],
  smith: ['#234474','#438099']
};
const both = [-1,1];
function bench(role) {
  const c = craft(), {box,gem,part} = c;
  const [cloth, bright] = houses[role];
  const drum = (color,x,y,z,r,h,tilt=0,top=1) =>
    part(new T.CylinderGeometry(top,1,1,10),color,x,y,z,r,h,r,0,tilt);
  const disc = (color,x,y,z,r) => drum(color,x,y,z,r,.04,Math.PI/2);
  function crest(x,y,z,k) {
    disc(timber,x,y,z,k);
    disc(gold,x,y,z-.03,k*.94);
    disc(cloth,x,y,z-.06,k*.84);
    if (role==='keeper') {
      disc(cream,x,y-.16*k,z-.09,.35*k);
      for (const s of both) for (let i=0;i<2;i++)
        disc(cream,x+s*k*(.17+i*.31),y+k*(.39-i*.21),z-.1,.14*k);
    } else if (role==='ranger') {
      [cream,cloth,gold].forEach((v,i)=>disc(v,x,y,z-.09-i*.03,k*(.62-i*.19)));
      box(timber,x-.29*k,y+.29*k,z-.2,.074*k,1.04*k,.07,Math.PI/4);
      gem(cream,x-.59*k,y+.59*k,z-.2,.27*k,.45*k,.09,Math.PI/4);
    } else {
      for (const s of both) {
        box(cream,x+s*.08*k,y+.1*k,z-.1,k*.13,k*1.05,.07,-s*.72);
        box(gold,x-s*.25*k,y-.29*k,z-.13,k*.5,k*.11,.07,-s*.72);
        box(cedar,x-s*.35*k,y-.41*k,z-.12,k*.11,k*.28,.07,-s*.72);
      }
    }
  }
  function planter(x,y,z) {
    box(cedar,x,y,z,1.92,.32,.41);
    box(timber,x,y+.16,z,2,.08,.47);
    for(const s of both) box(gold,x+s*.74,y,z,.069,.33,.428);
    for(let i=-4;i<=4;i++){
      const px=x+i*.2, py=y+.25+.035*Math.sin(i*4);
      gem(i%2?'#398461':'#7dab47',px,py,z,.38,.47,.46,i*.69);
      gem('#20624b',px,py-.15,z-.21,.18,.4,.16,-i*.43);
      if(i%3!==0) gem(i%2?'#ff7451':'#ffdb87',px,py+.1,z-.14,.19,.22,.21,i);
    }
  }
  return {...c, cloth, bright, drum, disc, crest, planter};
}

function street(role,doorWidth=1.8) {
  const edge=doorWidth/2+.13;
  const {box,gem,cloth,bright,crest,planter,finish} = bench(role);
  // Staggered paving, sill and two leafy window boxes. The split valance and
  // badge sit outside the wall and leave the original doorway clear.
  for(let j=0;j<8;j++) for(let i=0;i<8;i++) {
    const stagger = j%2 && !i ? .5 : 1;
    const x=-5.5+(i+stagger*.5-(j%2&&i?.5:0))*1.375;
    const shade=['#cd9875','#d5ab87','#c89873','#deb790'][(i*7+j*j+Math.floor(i/3))%4];
    box(shade,x,.078,-1.165-j*.808,1.375*stagger-.026,.012,.788);
    if(j%2&&!i) box(shade,5.156,.078,-1.165-j*.808,.66,.012,.788);
  }
  for(const s of both) {
    box(timber,s*edge,1.33,-.78,.18,2.66,.22);
    for(const y of [.28,1.83,2.43]) box(gold,s*edge,y,-.78,.21,.095,.253);
    box(cedar,s*2.66,2.6,-1.66,3.41,.12,.12);
    for(let i=0;i<5;i++) {
      const x=s*(1.42+i*.67), stripe=i%2?cream:cloth;
      box(stripe,x,2.825,-1.2,.671,.094,1.27,0,-.26);
      box(stripe,x,2.49,-1.79,.666,.29,.069);
      gem(stripe,x,2.34,-1.79,.66,.32,.08);
      gem(i%2?bright:gold,x,2.4,-1.835,.11,.14,.03);
    }
    crest(s*2.59,1.61,-.985,.56);
    planter(s*2.64,.54,-1);
    box(iron,s*3.95,.37,-.94,.39,.56,.39);
    box(gold,s*3.95,.65,-.94,.41,.081,.41);
    box(gold,s*3.95,2,-.94,.33,.081,.33);
    box(cedar,s*1.44,2.96,-.84,1.55,.14,.2,-s*.43);
    box(gold,s*(edge-.365),.204,-.88,.046,.02,.72);
  }
  for(let i=0;i<4;i++) box(i%2?cedar:timber,0,.131+i*.011,-1.28+i*.22,doorWidth-.01,.053,.214);
  box(timber,0,3.02,-1,2.29,.74,.29);
  box(cloth,0,3.02,-1.17,2.08,.57,.06);
  for(const s of both) {
    box(gold,0,3.02+s*.306,-1.205,2.17,.051,.055);
    gem(gold,s*1.075,3.02,-1.22,.23,.35,.12);
  }
  return finish();
}

function interior(role, stock, drawing, samples) {
  const {box,gem,drum,disc,crest,cloth,bright,append,finish}=bench(role);
  function display(slot,x,y,z,size,turn=0) {
    const line = stock.get(slot);
    if (!line?.look) return;
    let g = dressPart(drawing, line.look);
    if (!g) {
      const raw = craft();
      for (const p of line.look.parts) raw.box(p.color,...p.at,...p.size);
      g = raw.finish();
    }
    g.rotateY(slot==='weapon'?Math.PI/2:Math.PI).rotateZ(turn);
    g.computeBoundingBox();
    const center = g.boundingBox.getCenter(new T.Vector3());
    g.translate(-center.x,-center.y,-center.z).scale(size,size,size).translate(x,y,z);
    if (z < 3) samples.push([line.id,g]);
    else append(g);
  }
  function flask(x,y,z,color) {
    drum(iron,x,y+.025,z,.105,.05);
    drum(color,x,y+.135,z,.139,.194,0,.83);
    drum(gold,x,y+.235,z,.103,.055);
    drum(cream,x,y+.301,z,.06,.09);
    drum(cedar,x,y+.353,z,.056,.053);
    gem(cream,x-.045,y+.16,z-.119,.03,.08,.033,-.33);
  }
  function candle(x,y,z) {
    drum(gold,x,y+.03,z,.128,.06);
    drum(cream,x,y+.144,z,.06,.209);
    gem('#ff9e18',x,y+.337,z,.132,.228,.125);
    gem('#fffdb1',x,y+.316,z-.036,.063,.163,.073);
  }
  // The rear wall has a profession badge and a pair of display recesses.
  for(let i=-9;i<=9;i++) {
    box(i%2?'#603339':'#6f3935',i*.446,1.99,6.26,.438,3.64,.13);
    box(i%2?'#965039':'#a35e40',i*.446,.153,3.15,.439,.014,6.42);
  }
  for(const s of both) {
    box(timber,s*2,2,6.105,2.39,3.45,.24);
    box(cloth,s*2,2,5.97,2.08,3.23,.05);
    for(const t of both) {
      box(gold,s*2+t*.958,2,5.92,.035,3.04,.05);
      box(gold,s*2,2+t*1.52,5.92,1.95,.035,.05);
      gem(gold,s*2+t*.86,3.39,5.88,.17,.18,.085);
    }
    if (role==='smith') {
      if(s===1) display('body',2,2.29,5.65,2.68);
      else for(const t of both) display('weapon',-2,2.25,5.75+t*.065,1.68,t*.68);
    } else crest(s*2,2.17,5.8,.81);
    box(timber,s*2,1.24,5.83,2.22,.12,.49);
    for(let i=0;i<4;i++) flask(s*2-.74+i*.32,1.3,5.75,i%2?bright:'#de5749');
    candle(s*2+.74,1.3,5.75);
    // Replace the ten proxy boxes with a line of stamped ingots or stoppered bottles.
    for(let j=0;j<5;j++) {
      const x=s*3.71,z=2+j*.79;
      if(role==='smith' && j%2===0) {
        for(let i=0;i<3;i++) {
          const h=1.26+(i===2?.139:0);
          box(j===2?'#e5aa4c':'#96abc7',x+(i===2?0:i?.138:-.138),h,z,.25,.13,.48);
          box(iron,x+(i===2?0:i?.138:-.138),h+.061,z,.131,.019,.112);
        }
      } else for(const t of both) flask(x+t*.127,1.19,z+t*.109,t===1?bright:'#e45838');
    }
    box(gold,s*3.361,1.12,3.6,.035,.061,4.4);
    for(const h of [.26,.9]) box(gold,s*1.72,h,2.103,.07,.08,.068);
    box(timber,s*1.72,.58,2.11,.19,.83,.062);
    box(gold,s*.703,.196,1.02,.027,.015,2.82);
    candle(s*1.786,1.12,2.46);
  }
  crest(0,2.86,5.99,.73);
  box(cedar,0,.586,2.121,3.66,.793,.057);
  for(const y of [.24,.92,1.047]) box(gold,0,y,2.063,3.8,.043,.041);
  box(cloth,0,.658,2.052,1.12,.796,.029);
  crest(0,.623,2.021,.306);
  if(role==='smith') {
    // Match the actual wardrobe, including its authored colour and socket.
    box(timber,-1.1,1.174,2.44,1.08,.127,.51);
    box(gold,-1.1,1.237,2.44,1.103,.019,.535);
    for(const s of both) box(gold,-1.1+s*.31,1.375,2.44,.048,.27,.059);
    display('weapon',-1.1,1.503,2.416,1.09,1.44);
    drum(timber,-.125,1.16,2.48,.216,.102);
    drum(gold,-.125,1.34,2.48,.041,.26);
    display('body',-.125,1.564,2.48,1.26);
    box(iron,1.452,1.324,2.43,.296,.419,.159);
    display('charm',1.452,1.367,2.319,1.3);
  } else {
    for(let j=0;j<3;j++) flask(-1.334+j*.36,1.116,2.39,j===1?bright:'#e45336');
    for(let j=0;j<3;j++) box(j%2?gold:cedar,1.263,1.159+j*.087,2.46,.44,.078,.32);
  }
  return finish();
}

// Keep tall scenery outside the enclosing collision. Orient each run towards
// the row of doors and derive the relief from the real wall length.
function verge(wall, centre) {
  const {part,box,gem,finish}=craft();
  const across=wall.half[0]>wall.half[2];
  const half=wall.half[across?0:2], depth=wall.half[across?2:0], h=wall.half[1]*2;
  const yaw=across ? (wall.at[2]>centre[2]?0:Math.PI) : (wall.at[0]>centre[0]?Math.PI/2:-Math.PI/2);
  const n=Math.ceil(half/1.65), span=half*2/n;
  for(let i=0;i<n;i++) {
    const x=-half+(i+.5)*span;
    box(i%2?'#b57b61':'#c88d72',x,h*.5,-depth-.017,span-.02,h,.047);
    for(const dy of [.25,h-.48,h-.14]) box(timber,x,dy,-depth-.067,span,.14,.139);
    for(const s of both) {
      box(cedar,x,h+.084,depth*s*.71,span,.19,depth*1.94,0,s*.35);
      box('#804035',x,h-.017,depth*s*1.51,span,.111,.118);
    }
    box(timber,x-span*.5,h*.5,-depth-.107,.21,h+.22,.24);
    box(gold,x-span*.5,h-.33,-depth-.107,.222,.086,.25);
    // Layer the pine crowns against the sky, keeping the centre lane free.
    const height=h+1.6+Math.sin(i*14)*1.12;
    for (let j=0;j<3;j++){
      const radius=2.46-j*.54;
      const fir=new T.ConeGeometry(1,1,12);
      const p=fir.attributes.position;
      for(let v=0;v<p.count;v++) if(p.getY(v)<0){
        const angle=Math.atan2(p.getX(v),p.getZ(v));
        p.setY(v,p.getY(v)+.119*Math.cos(6*angle));
      }
      part(fir,['#214e46','#286451','#498355'][j],x,height+j*1.12,3+i%2,radius,3.28,radius);
    }
    // A row behind the firs breaks up the skyline.
    part(new T.IcosahedronGeometry(1,0),'#497b60',x+1.17,height+1,5,2.11,1.6,2.8,i);
    for (let j=-2;j<=2;j++) {
      const py=.55+.25*Math.cos((i+j)*7);
      gem(j%2?'#427951':'#789548',x+j*span*.19,py,-depth-.115,.95,1.16,.412,.34*j);
      gem(j%2?'#eeaf45':'#f07d56',x+j*span*.19,py+.16,-depth-.293,.173,.179,.097,.45*j);
    }
  }
  box(timber,0,h+.225,0,half*2,.15,.19);
  return finish().rotateY(yaw);
}

// Two static meshes per visited shop. Each sellable sample can disappear independently. No vertex construction on the camp path.
// Hysteresis retains the current presentation on short trips across a boundary.
export function marketArt(entry, level, kit, {stalls,boundaries}, people) {
  const material = new T.MeshLambertMaterial({vertexColors:true});
  const looks = looksOf(level.looks), layers=[];
  function unload(mesh) {
    mesh.removeFromParent();
    mesh.traverse(child=>child.geometry?.dispose());
    return null;
  }
  const solids = new Map(level.solids.map(b=>[b.id,b]));
  for(const stall of stalls) {
    const r=level.rooms.find(r=>r.id===stall?.room);
    const p=level.spots.find(p=>p.id===stall?.person);
    if(!r || !p || !Object.hasOwn(houses,p.attire) || r.w!==9 || r.d!==7.4) continue;
    const stock = new Map();
    for(const line of p.shop?.stock || []) {
      const item=level.items.find(d=>d.id===line.item);
      if(item?.kind==='gear') stock.set(item.slot,{id:item.id,look:lookOf(item,looks)});
    }
    for(const key of Array.isArray(stall.covers)?stall.covers:[]) {
      const b=solids.get(key);
      if (b?.shape==='box' && Math.abs(b.at[0]-r.at[0])<r.w/2 && Math.abs(b.at[2]-r.at[2])<r.d/2)
        entry.replacements.add(b);
    }
    const layer = (reach, build) => {
      let mesh;
      layers.push(eye=>{
        const d=Math.hypot(eye.x-r.at[0],eye.z-r.at[2]);
        const near=d<reach+(mesh?.visible?3:0);
        if(mesh && entry.stream && d>reach+24)mesh=unload(mesh);
        if(near && !mesh) {
          const samples=[];
          mesh=new T.Mesh(build(samples),material);
          for (const [id,g] of samples) {
            const model=new T.Mesh(g,material);
            model.userData.item=id;
            mesh.add(model);
          }
          mesh.position.fromArray(r.at);
          mesh.rotation.y=(r.yaw||0)*Math.PI/180;
          mesh.translateZ(-3.2);
          mesh.receiveShadow=true;
          entry.root.add(mesh);
        }
        if(mesh) mesh.visible=near;
        const shop=near && people?.shop(p.id);
        if(shop) for (const child of mesh.children)
          child.visible=shop.inStock(child.userData.item);
      });
    };
    layer(39,()=>street(p.attire,r.doorWidth));
    layer(15,samples=>interior(p.attire,stock,kit.drawing,samples));
  }
  const centre=level.rooms.find(r=>r.id===stalls[0]?.room)?.at;
  if (centre && Array.isArray(boundaries)) for(const key of boundaries) {
    const b=solids.get(key);
    if (b?.shape!=='box' || b.yaw || Math.max(...b.half)>30) continue;
    let mesh;
    layers.push(eye=>{
      const d=Math.hypot(eye.x-b.at[0],eye.z-b.at[2]);
      const near=d<56;
      if(mesh && entry.stream && d>80)mesh=unload(mesh);
      if(near && !mesh) {
        mesh=new T.Mesh(verge(b,centre),material);
        mesh.position.fromArray(b.at);
        mesh.receiveShadow=true;
        entry.root.add(mesh);
      }
      if(mesh) mesh.visible=near;
    });
  }
  return eye=>{for(const show of layers) show(eye);};
}
