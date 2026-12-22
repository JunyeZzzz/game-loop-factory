import { TRIAL_NIGHTS } from './first-layout.js';
import { fillTable } from './spawns.js';

// Real solids, terrain, loot and lamps. A change to the drawing cannot move
// these or change what can be reached. The landmarks use the normal line HUD.
export function landmark(type) {
  const parts=[];
  const add=(shape,size,at,color,role)=>parts.push({shape,size,at,color,...(role?{role}:{})});
  const drum=(d,y,h,color)=>add('cyl',[d,h],[0,y+h/2,0],color);
  const cone=(d,y,h,color,role)=>add('cone',[d,h],[0,y+h/2,0],color,role);
  const slate='#334762', ivory='#f9e9bb', coral='#d54533', gold='#ffbc46';
  drum(3.6,0,.28,slate); drum(3.3,.28,.2,ivory);
  if (type==='beacon') {
    drum(2.9,.48,.42,'#695f66');
    for (let i=0;i<5;i++) drum(2.64-.18*i,.9+i*.84,.86,i%2?coral:ivory);
    drum(2.9,5.1,.24,slate); drum(2.75,5.34,.12,gold);
    drum(1.72,5.46,1.32,'#ffdc6d');
    for (let j=0;j<8;j++) {
      const a=j*Math.PI/4;
      add('cyl',[.12,1.33],[Math.cos(a)*.94,6.11,Math.sin(a)*.94],slate);
    }
    drum(2.42,6.78,.15,slate); cone(2.8,6.93,.99,coral); drum(.13,7.88,.75,slate);
    add('ball',[.32],[0,8.67,0],gold);
    add('box',[.72,1.46,.18],[0,1.46,-1.31],slate);
    for(const y of [2.95,4.55]) add('box',[.34,.52,.16],[0,y,-1.14],slate);
  } else {
    drum(2.86,.48,.36,'#994435'); drum(2.56,.84,.15,gold);
    drum(2.22,.99,.58,slate); drum(2.62,1.57,.14,gold);
    for(let j=0;j<8;j++){
      const a=j*Math.PI/4;
      add('cyl',[.31,1.18],[Math.cos(a)*1.17,1.45,Math.sin(a)*1.17],'#904728');
      add('ball',[.34],[Math.cos(a)*1.17,2.04,Math.sin(a)*1.17],gold);
    }
    cone(1.92,1.65,2.35,'#ff661e','flame');
    for(const d of [-1,1]) add('cone',[.91,1.7],[d*.46,2.54,-.34],'#ffbc26','flame');
    add('ball',[.95],[0,2.12,-.6],'#fff29d','flame');
  }
  return parts;
}

const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function gap(p,a,b) {
  const dx=b[0]-a[0], dz=b[1]-a[1];
  const k=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz||1)));
  return distance(p,[a[0]+k*dx,a[1]+k*dz]);
}

export function furnishWorld(s,w,r,rnd) {
  const t=s.pieces.find(p=>p.kind==='terrain');
  const W=t.size[0]/2, D=t.size[1]/2;
  const sea=w.landform==='coast', river=w.landform==='valley';
  const placed=[], roles={};
  let serial=0;
  function put(kind,[x,z],more={}) {
    const id='site-'+(++serial);
    s.pieces.push({kind,id,at:[x,0,z],ground:true,...more}); placed.push([x,z]);
    return id;
  }
  const feature=(type,at,size,h,edge=3,extra={})=>t.features.push({type,at,size,h,edge,...extra});
  const water=(x,z,width,depth)=> {
    feature('dig',[x,z],[width,depth],-1.6,2);
    s.pieces.push({kind:'water',id:'water-'+(++serial),at:[x,-2,z],size:[width,1.72,depth]});
  };
  const block=(x,y,z,size,color,extra={})=>put('box',[x,z],{at:[x,y,z],size,color,...extra});
  t.seed=w.seed;
  if (river && w.habitats>=4) t.snowLine=2.65;
  const lanes=t.features;
  t.features=[];
  if(sea) {
    const shore=w.habitats?21:11;
    for (const d of [-1,1]) {
      const limit=d<0&&w.approaches===3?20:shore;
      water(0,d*(D+limit)/2,2*W+2,D-limit+2);
      // Piers reach across the water. The same walkable plateaus appear on the map.
      for (const x of [-W*.60,W*.60]) feature('plateau',[x,d*limit],[7,10],.28,1);
    }
    if (r.spawn[1]<-11 && !w.habitats) {
      feature('flat',[0,-15],[13.5,16],.15,1);
      for (const side of [-1,1]) for(const z of [-12,-20]) {
        put('cyl',[side*6,z],{r:.27,h:1.1,color:'#894735'});
        put('lantern',[side*6,z+.55]);
      }
    }
    for(const x of [-W+5,W-5]) feature('plateau',[x,4],[10,11],4,4);
  } else {
    for (const d of [-1,1]) {
      feature('plateau',[d*(W-2),0],[16,D*2],6,6);
      feature('plateau',[0,d*(D-2)],[W*2,15],7,6);
      for(let i=0;i<6;i++) {
        const x=(i/5-.5)*W*1.8;
        feature('plateau',[x,d*(D-3)],[12+rnd()*8,14+rnd()*5],8+rnd()*6,7);
      }
    }
    if (river) {
      const z=r.bridge||10;
      water(0,z,2*W-14,8);
      feature('flat',[0,z],[5.6,12],.08,1);
      for (let i=-5;i<=5;i++) block(0,.1,z+i,[4.3,.13,.96],i%2?'#ab6643':'#c5814e',{surface:'wood',collide:false,ground:false});
      for (const side of [-1,1]) {
        for (const i of [-5,0,5]) put('cyl',[side*2.11,z+i],{r:.15,h:1.2,color:'#764639'});
        block(side*2.11,1,z,[.17,.14,10],'#be7341');
      }
    } else {
      for(const side of [-1,1]) feature('plateau',[side*12,20],[12,15],5.4,4);
    }
    if(w.habitats>=4) feature('plateau',[0,Math.max(r.reach+4,r.bridge+15)],[23,18],3.5,6);
  }
  feature('flat',r.hub,[10,9],0,1,{paint:'stone'});
  const paths=r.trails.map(q=>q.path).concat(r.roads.map(q=>[...q.path,r.hub]));
  paths.push([r.spawn,r.hub]);
  if (s.waves) {
    // Keep each whole arrival row clear, including the larger later waves.
    const gates = s.pieces.filter(p=>p.kind==='spawner');
    const more = 1 + (TRIAL_NIGHTS-1) * s.harder.more;
    const rows = fillTable(s.waves.table,gates,()=>null,undefined,{more});
    for (const f of rows) {
      const origin = gates.find(g=>g.id===f.from).at;
      paths.push([[origin[0],origin[2]],[f.at[0],f.at[2]]]);
    }
  }
  for(const trail of [...r.trails,{path:[r.spawn,r.hub]}]) {
    for(let i=1;i<trail.path.length;i++)t.features.push({type:'road',from:trail.path[i-1],to:trail.path[i],w:3,edge:1});
  }
  t.features.push(...lanes);
  for(const [i,at] of r.supplies.entries()) put('chest',at,{name:sea?'海运物资':'远行补给',yaw:at[1]>0?180:0,drops:[{gold:12+i*3}]});
  for(const d of [-1,1]) {
    const flagColor=sea?'#1084a1':'#bb3435';
    put('flag',[d*3.9,2.1],{color:flagColor,yaw:d===1?0:180});
    put('lantern',[d*3.6,sea?-2.2:.4]);
    if(sea) {
      put('barrels',[d*12,w.habitats?11:8]);
      put('crates',w.approaches?[d*7.8,-7]:[d*16,-12]);
      if (!w.habitats) put('rowboat',[d*16,13],{at:[d*16,-.29,13],ground:false,yaw:d*28});
    } else {
      put('house',[d*11,3],{size:[6,4,5],floors:1,yaw:d*18,name:d>0?'巡林屋':'驿站',color:'#a06441'});
      put('barrels',[d*7,-.8]);
      put('lantern',[d*7.6,1]);
      put('flag',[d*7.4,-2.3],{color:flagColor,yaw:d*90});
    }
  }
  if(!s.line) put('fire',r.hub);
  // Scatter only away from the full width of travel, interaction and
  // deployment. A finite candidate budget prevents expensive retries.
  const pins=[r.spawn,r.hub,...r.habitats.map(h=>h.at),...r.posts.map(p=>p.at),...r.supplies];
  const reserved = a => pins.some(p=>distance(a,p)<5) || placed.some(p=>distance(a,p)<3) ||
    paths.some(path=>path.some((p,k)=>k>0&&gap(a,path[k-1],p)<4));
  // The material of a landmark follows its habitat. Removing that branch
  // removes the landmark too. These landmarks obey the same approach rules.
  for (const {zone,at:[x,z]} of r.habitats) {
    if (zone==='ore') {
      for(const [dx,dz] of [[0,-5],[-4,-4],[-5,0],[-5,4],[4,-5]]) {
        if (reserved([x+dx,z+dz])) continue;
        roles[block(x+dx,-.12,z+dz,[1,1.6+rnd()*3,1],'#9162df',{yaw:45})]='crystal';
      }
    }
    if (zone==='woods' || zone==='rocks') {
      for(const [dx,dz] of [[5,0],[4,4],[4,-4],[0,-6],[-4,-5],[7,-3]]) {
        const a=[x+dx,z+dz];
        if (Math.abs(a[0])>W-4 || (!sea && river && Math.abs(a[1]-r.bridge)<5) || reserved(a)) continue;
        if (zone==='woods') put('tree',a,{h:6.8+rnd()*1.7});
        else put('rock',a,{yaw:rnd()*180});
      }
    }
  }
  // Preserve the open approach to the starting field for movement and
  // future additions, without baking tower placements into a solo level.
  const target=sea?12:66;
  let planted=0;
  for(let i=0;i<target*16 && planted<target;i++){
    const a=[(rnd()*2-1)*(W-3),(rnd()*2-1)*(D-4)], [x,z]=a;
    if(sea && (Math.abs(z)>(w.habitats?17:9) || Math.abs(x)<12))continue;
    if(!sea && river && Math.abs(z-(r.bridge||10))<5)continue;
    if(reserved(a))continue;
    if(!w.approaches && z<0 && z>-12 && Math.abs(x)<24)continue;
    if(z<0 && Math.abs(x)<8 || z<-10 && w.approaches && z< -r.reach*.65)continue;
    if(sea || (x<0 && rnd()<.25))put('rock',a,{yaw:rnd()*180});
    else put('tree',a,{h:3.4+rnd()*4.8});
    planted++;
  }
  s.presentation={pieces:roles};
}
