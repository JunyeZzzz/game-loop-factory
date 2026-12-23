// Painted on a transparent square, shared by every matching instance.
// Radii and heights come from the playfield. No screen-space radius guesses.
import * as T from 'three';

const maps=new Map();
const colors={
  water:['#05487d','#1fc5da','#beffff'],oil:['#341d35','#ae5331','#ffcc7a'],
  ice:['#21589a','#73d2ff','#eefeff'],fire:['#6e2025','#ff632f','#fff4a9'],
  thunder:['#432782','#bf83ff','#fff3ff'],steam:['#5d808e','#c0dbdc','#fffbf1'],
  aim:['#173d44','#53edc2','#fff5ba'],blocked:['#5a1523','#fb4854','#ffe0ad']
};
const kinds={spark:'thunder',blaze:'fire',frost:'ice'};
const tau=Math.PI*2;
export function stampMap(kind,surface=false) {
  const k=kinds[kind] || kind, key=k+(surface?'-pool':'-sight');
  if(maps.has(key))return maps.get(key);
  const [dark,mid,light]=colors[k] || colors.aim;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const c=canvas.getContext('2d');
  c.translate(256,256);
  c.lineCap=c.lineJoin='round';
  function path(points,stroke,width,fill) {
    c.beginPath();
    for(const [x,y] of points)c.lineTo(x,y);
    if(fill){c.closePath();c.fillStyle=fill;c.fill();}
    if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke();}
  }
  function arc(x,y,r,a,b,color,width) {
    c.beginPath();c.arc(x,y,r,a,b);
    c.strokeStyle=color;c.lineWidth=width;c.stroke();
  }
  const wash=c.createRadialGradient(0,0,0,0,0,256);
  wash.addColorStop(0,dark+(surface?'d5':'24'));
  wash.addColorStop(.71,mid+(surface?'b5':'1a'));
  wash.addColorStop(1,dark+(surface?'dc':'90'));
  if(surface){
    const shore=[];
    for(let i=0;i<180;i++) {
      const t=i*tau/180,r=244+6*Math.sin(7*t)+4*Math.sin(13*t+.7)+2*Math.cos(27*t);
      shore.push([r*Math.cos(t),r*Math.sin(t)]);
    }
    path(shore,dark,9,wash);
    path(shore,light+'ef',7);
    c.clip();
    if(k==='water'||k==='oil'){
      // Broken reflected sky and foam are wide enough to survive the
      // minimap-scale view. Dark slicks have a warm, swirling sheen instead.
      for(let i=0;i<5;i++){
        const x=-142+i*69,y=i%2?75:-81;
        if(k==='water'){
          c.save();c.translate(x,y);c.rotate(-.17);
          path([[-71,9],[-16,-13],[6,-3],[54,-19],[82,-10],[9,11],[-24,4]],null,0,light+'d9');
          path([[-28,31],[23,20],[42,27]],null,0,light);
          c.restore();
        }else{
          arc(x,y,48,.38*i,.38*i+4.9,dark,32);
          arc(x,y,35,.38*i,.38*i+2.4,light,10);
        }
      }
      for(let i=0;i<6;i++)arc(0,0,222,i*1.047,i*1.047+.48,light,8);
    }
    // Light catches broken ridges, pools collect small glints along the shore.
    for(let i=0;i<30;i++){
      const a=i*2.39996,d=35+207*Math.sqrt(i/30),x=Math.cos(a)*d,y=Math.sin(a)*d;
      const w=12+i%5*5;
      if(k==='ice'){
        path([[x-w,y+15],[x-6,y-36],[x+w,y-46],[x+w+12,y+4],[x+6,y+26]],light+'90',2,light+(i%2?'40':'13'));
      }else if(k==='fire'||k==='thunder'){
        path([[x-18,y],[x,y-14],[x+12,y-5],[x+w,y-25]],light,4);
        path([[x-13,y+9],[x,y-7],[x+19,y+4]],mid,8);
      }else{
        c.save();c.translate(x,y);c.scale(1,.5);
        arc(0,0,w,.25,2.67,light+'cf',7);
        arc(4,-9,w*1.36,3.55,5.4,mid,5);
        arc(w+7,-6,2,0,tau,light,4);
        c.restore();
      }
    }
  }else{
    arc(0,0,167,0,tau,wash,168);
    // Extend the branches or tongues from a trap's hub toward the
    // actual edge. Do not rely on the glyph hidden under its base.
    if(k==='ice'||k==='fire'){
      for(let i=0;i<6;i++){
        c.rotate(tau/6);
        if(k==='ice'){
          for(const v of [[[0,51],[0,203]],[[-46,176],[0,134],[46,176]],[[-28,123],[0,96],[28,123]]]){
            path(v,dark+'ac',15);path(v,light+'ed',7);
          }
          path([[0,227],[-13,195],[0,170],[13,195]],dark,4,mid);
        }else{
          path([[0,73],[-36,147],[-7,140],[-17,208],[34,138],[19,148]],dark,7,mid+'e7');
          path([[0,100],[-8,161],[14,132]],null,0,light);
        }
      }
    }
    for(let i=0;i<8;i++){
      c.rotate(tau/8);
      for(const [r,w,ink] of [[248,11,dark],[248,5,mid],[236,3,light],[213,3,mid]]){
        arc(0,0,r,.093,.694,ink,w);
      }
      for(let j=-2;j<=2;j++){
        c.save();c.rotate(tau/16+j*.083);
        path([[219,0],[j?224:231,0]],light,3);
        c.restore();
      }
      path([[251,0],[225,15],[i%2?204:183,0],[225,-15]],light,4,dark);
      path([[240,0],[225,7],[212,0],[225,-7]],null,0,mid);
    }
    // The central glyph lets colour-blind players identify the selected cast.
    const glyphs={
      water:[[-4,-67],[-44,-6],[-47,21],[-32,46],[0,57],[31,47],[46,18],[39,-10]],
      fire:[[-8,-73],[-8,-18],[-35,3],[-42,-21],[-56,19],[-33,50],[5,63],[43,40],[55,-7],[32,2],[27,-35]],
      thunder:[[6,-73],[-48,13],[-9,10],[-22,74],[50,-14],[10,-10],[38,-73]],
      blocked:[[-44,-60],[0,-17],[44,-60],[60,-44],[17,0],[60,44],[44,60],[0,17],[-44,60],[-60,44],[-17,0],[-60,-44]]
    };
    if(glyphs[k]){
      path(glyphs[k],dark,16,mid);
      path(glyphs[k],light,6,mid);
      if(k==='water')arc(0,8,31,.36,1.64,light,7);
    }else if(k==='ice'){
      for(let i=0;i<6;i++){
        c.rotate(tau/6);
        for(const a of [[[0,0],[0,73]],[[-21,54],[0,32],[21,54]]]){
          path(a,dark,15);path(a,light,8);
        }
      }
    }else for(let i=0;i<4;i++){
      c.rotate(tau/4);path([[-28,85],[0,55],[28,85]],dark,14);path([[-28,85],[0,55],[28,85]],light,7);
    }
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  maps.set(key,map);
  return map;
}

export function rangeStamp(parent,ground) {
  const mat=new T.MeshBasicMaterial({map:stampMap('aim'),transparent:true,depthWrite:false,side:T.DoubleSide});
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2,18,18).rotateX(-Math.PI/2),mat);
  // The initial overhead camera looks toward +z. Orient the droplet and
  // flame accordingly without rotating the shared terrain sample grid.
  const uv=mesh.geometry.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,1-uv.getX(i),1-uv.getY(i));
  mesh.renderOrder=15;
  parent.add(mesh);
  let x,y,z,r;
  mesh.fit=(at,radius,key,local=false)=>{
    mesh.visible=true;
    mat.map=stampMap(key);
    if(at[0]===x && at[1]===y && at[2]===z && r===radius)return;
    [x,y,z]=at;r=radius;
    if(!local)mesh.position.set(x,y,z);
    mesh.scale.set(r,1,r);
    const p=mesh.geometry.attributes.position;
    for(let i=0;i<p.count;i++) {
      const h=ground?.(x+p.getX(i)*r,z+p.getZ(i)*r);
      p.setY(i,(h??y)-y+.095);
    }
    p.needsUpdate=true;
    mesh.geometry.computeBoundingSphere();
  };
  return mesh;
}
