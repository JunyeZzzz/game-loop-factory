// The outer trails of this one campaign. A bend below is also a real,
// graded road, a junction on the atlas and a route a companion can walk.
export function frontier(s) {
  const field=s.pieces.find(p=>p.kind==='terrain'), watch=s.waves.watch;
  // Retain the original metre grid in the valley. Leave the town on its
  // own land, across the gap beyond the western cliffs.
  field.size=[176,248]; field.at=[-10,0,-20]; // x -98..78, z -144..104
  const rim=field.features.filter(f=>f.type==='plateau' && (Math.abs(f.at[0])===76 || Math.abs(f.at[1])===92));
  field.features=field.features.filter(f=>!rim.includes(f));
  const plateau=(x,z,h,r,edge=6)=>({type:'plateau',at:[x,z],h,r,edge,wobble:.14});
  const flat=(x,z,h,w,d,edge=3)=>({type:'flat',at:[x,z],h,size:[w,d],edge});
  const road=(a,b,w=5.2)=>({type:'road',from:a,to:b,w,edge:3.4});
  // Backdrop, shoulder and summit. Keep the central battlefield and the
  // four existing night approaches completely clear.
  const backdrop=[];
  for(let i=0;i<13;i++) for(const z of [-145,105])
    backdrop.push(plateau(-97+i*14.5,z,7+(i*7%11),14,9));
  for(let i=0;i<18;i++) for(const x of [-99,79])
    backdrop.push(plateau(x,-142+i*14.3,6+(i*5%9),12,9));
  for(const peak of [[-75,60,13,20],[-60,86,11,15],[-43,80,6,13],[-22,72,5,14],
    [-76,27,8,17],[-76,-18,12,16],[-53,-40,9,12],[-25,-62,6,10],[-14,-89,16,15],
    [-65,-99,17,19],[-55,-124,14,18],[-15,-126,8,11],[33,-115,16,11],
    [34,-21,9,11],[42,20,9,11],[37,62,8,14],[13,76,6,14],[54,74,12,23],
    [57,-118,7,15],[22,-96,10,12],[-63,-79,10,16],[-34,-87,9,18]])
    backdrop.push(plateau(...peak));
  field.features.unshift(...backdrop);
  const f=field.features;
  const outskirts=[
    ['mill',52,40,6,19], ['port',52,-38,1.6,19], ['light',52,-90,5.6,19],
    ['fort',10,-119,14,24], ['lake',-38,-106,9,20], ['pine',-72,-50,8,18]
  ];
  for(const [,x,z,h,r] of outskirts) f.push(plateau(x,z,h,r),flat(x,z,h,21,19,3));
  // A low, flooded cut with two dry crossings. The timber deck rests on
  // continuous walkable ground, so the followers and hero use the same path.
  f.push({type:'dig',at:[53,-63],size:[53,29],edge:5,h:-3.4},
    flat(52,-50,1.6,12,10),flat(52,-76,1.6,11,11),
    flat(19,-79,6,11,9),flat(-47,-81,6,10,10),
    flat(-19,-108,8,10,9),flat(30,-101,8,12,10),
    flat(8,-107,12,10,9),flat(25,-119,14,10,10),flat(-2,-119,14,10,10),
    flat(52,17,3,12,11),flat(35,48,4,10,10),flat(-73,-24,8,10,10));
  s.pieces.push({kind:'water',id:'salt-inlet',at:[53,-2.6,-63],size:[50,2.22,27]});
  const nodes={
    camp:[0,0],grass:[-28,-28],wood:[-30,30],mine:[0,-39],ridge:[-56,0],
    peak:[0,-72],orchard:[-49,63],north:[0,46],west:[52,0],
    pass:[18,-54],south:[18,-18],watch:[22,57],fork:[22,22],
    approach:[8,-107],postern:[25,-119],quarry:[-2,-119],
    coach:[6.68,4.28],hut:[18,8],entry:[14,8],turn:[11,6],ember:[10,1],
    provisions:[-18,-1.8],row:[-10,-1.8],shop:[-14,-1.8],
    lane:[0,17],exit:[-4,32],outpost:[-7,38],tower:[-13,38],door:[-10,38],
    split:[-7,48],apothecary:[-13,48],entrance:[-10,48],
    bank:[-34,-22],bridge:[-50,-6],jetty:[52,-50],strand:[52,-76],
    bend:[19,-79],step:[30,-101],dell:[-19,-108],frost:[-47,-81],
    fir:[-73,-24],spur:[52,17],gate:[35,48],brook:[-27,-42],crest:[-5,61],
    ...Object.fromEntries(outskirts.map(([id,x,z])=>[id,[x,z]]))
  };
  const links=[];
  function trail(line,build=true,width) {
    const ids=line.split(' ');
    for(let i=1;i<ids.length;i++) {
      const a=ids[i-1],b=ids[i];
      links.push([a,b]);
      if(build)f.push(road(nodes[a],nodes[b],width));
    }
  }
  for(const line of ['camp grass wood camp mine peak grass','grass bank bridge ridge wood orchard ridge',
    'north lane camp west','camp south pass','camp fork watch',
    'camp row shop provisions','camp coach turn entry hut','coach ember','camp ember',
    'lane exit outpost door tower','outpost split entrance apothecary','split north'])trail(line,false);
  // The western meadows continue two spawn roads. The western bank below
  // the mine gives a choice of the tidal bridge or the inland saddle.
  trail('north watch gate mill spur west port jetty');
  trail('fork spur');trail('port pass mine');trail('south port');
  trail('jetty strand',true,4.5);
  trail('strand light step postern fort quarry dell lake frost pine fir ridge');
  trail('pass bend step');trail('bend peak');trail('bend strand');
  trail('peak approach fort');trail('peak frost');trail('grass brook pine');
  trail('mine brook');trail('peak lake');
  // Keep both side doors and the foot of the staircase at the same
  // elevation. A through ramp under the stairs could swallow the treads.
  f.push(flat(10,-119,14,24,22,3),flat(20,-117,14,15,14,3));
  // Blend the shoulder back to the plateau. Approaching one metre
  // inside the bend used to run into a lip steeper than the main road.
  f.push(road(nodes.step,[24,-114],7.2));
  // A northern pass back to the orchard without going through the camp.
  f.push(flat(-5,61,3,11,10));
  trail('north crest orchard',true,4.4);
  // Reuse the valley props on the shoulders of newly connected paths.
  for(const [id,x,z] of [['area-10-2',47,11],['area-10-3',57,8],['area-8-1',29,27],
    ['area-9-3',-10,55],['area-9-6',3,54]]) s.pieces.find(p=>p.id===id).at=[x,0,z];
  // Frame all destinations without including the detached town.
  watch.chart=[-10,-20,248];
  watch.trails={nodes,links};
  watch.places.push(
    ['风车岗',51.6,41.1,'山路集市 · 药剂和星莓'],
    ['芦湾渡口',52,-38,'渔船补给 · 码头有晶石','bay-crate'],
    ['潮火灯塔',52,-90,'点亮驿火 · 接通营地'],
    ['赤石关',10,-119,'正门有守军 · 西侧登墙取晶石','fort-crate'],
    ['星环观台',-38,-106,'点亮驿火 · 接通营地'],
    ['霜松谷',-72,-50,'猎场 · 猎人的军需','fir-crate']);
  watch.beacons=[
    {id:'camp-ember',name:'营地驿火',at:[10,1],land:[8.4,1],home:true},
    {id:'tide-ember',name:'潮火灯塔',at:[52,-90],land:[52,-88.3]},
    {id:'star-ember',name:'星环观台',at:[-38,-106],land:[-38,-104.3]}
  ];
  watch.places.push(['营地驿火',10,1,'点亮远方驿火后往返']);
  const start=s.pieces.length;
  const box=(id,x,z,w,h,d,color,y=0)=>s.pieces.push({kind:'box',id,at:[x,y,z],size:[w,h,d],color,ground:true});
  const chest=(id,name,x,z,drops)=>s.pieces.push({kind:'chest',id,name,at:[x,0,z],drops,ground:true,yaw:0,collectOnOpen:true});
  for(const b of watch.beacons)box(b.id,...b.at,1.06,.57,1.06,'#485167');
  // The mill has a solid foot, the trader stands on the approach.
  const post=(id,x,z,r,h,color)=>s.pieces.push({kind:'cyl',id,at:[x,0,z],ground:true,r,h,color});
  post('mill-foot',56,44,3.23,7.5,'#e6b778');
  for(const x of [-1,1]) for(const z of [-1,1])
    post('tide-leg-'+x+'-'+z,52+x*2.53,-90+z*2.53,.435,3.62,'#45506a');
  // The landing beside the boat is playable too. Anchor it at deck
  // height instead of sampling the sea bed below each plank.
  s.pieces.push({kind:'box',id:'pier',at:[58.3,1.39,-50.05],size:[2.72,.27,6.68],color:'#613a33'});
  const cache=(id,x,y,z)=>s.pieces.push({kind:'pickup',id,at:[x,y,z],form:'ore',item:'amber',n:3,restock:'period'});
  cache('cargo',58.3,1.69,-52.75);
  cache('battlement',10,18.36,-115);

  s.pieces.push({kind:'person',id:'field-merchant',at:[51.6,0,41.1],ground:true,yaw:180,attire:'keeper',
    name:'禾 · 山路集市',say:['赶路辛苦了。'],shop:{stock:[{item:'tonic',n:6},{item:'berry',n:6},{item:'ranger',n:1}]}});
  chest('bay-crate','渔船的干粮',54,-40,[{item:'tonic',n:3},{item:'berry',n:3}]);
  chest('fir-crate','雪地行囊',-74,-52,[{item:'ranger'},{item:'amber',n:3}]);
  chest('fort-crate','赤石关军械箱',10,-122,[{item:'seal'},{gold:18}]);
  // Two intact gatehouses leave a large pass-through. Climb the broken
  // western parapet from the side and cross above the main gate.
  for (const side of [-1,1]) {
    box('watch-stone-'+side,10+side*5,-115,4.6,4.35,3.4,'#93483b');
    box('watch-south-'+side,10+side*6,-126,2.6,4.5,2.6,'#854639');
  }
  box('fort-walk',10,-115,5.5,.45,3.3,'#c58452',3.9);
  for(let i=0;i<15;i++) box('wall-step-'+i,23.68-i*.44,-115,.54,(i+1)*.29,1.9,'#c58452');
  // The rare drop is earned in the field. The main road stays open to a
  // player passing underneath the wall or approaching from a different side.
  for(const [id,x,z] of [['red',7,-107],['snow',-71,-48]])
    s.pieces.push({kind:'foe',id:'scout-'+id,type:'shell',at:[x,0,z],ground:true,loot:'embers'});
  for(const [i,[x,z]] of [[49,16],[51,26],[40,46],[56,35],[46,-32],[40,-42],[51,-47],
    [52,-80],[37,-97],[17,-103],[3,-110],[-22,-108],[-47,-84],[-65,-50],[-73,-26],[-12,51]].entries()){
    const ore=z < -70 || x< -40;
    s.pieces.push({kind:'pickup',id:'trail-find-'+i,at:[x,0,z],ground:true,item:ore?'amber':'berry',
      form:ore?'ore':'berry',n:1,restock:'period'});
  }
  // Place woodland in irregular clumps clear of route centrelines.
  const paths=f.filter(p=>p.type==='road');
  const distance=(p,x,z)=>{
    const [a,b]=p.from,dx=p.to[0]-a,dz=p.to[1]-b;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
    return Math.hypot(x-a-t*dx,z-b-t*dz);
  };
  let seed=456;
  const pick=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  let n=0;
  for(const [cx,cz] of [[62,27],[33,36],[37,58],[22,76],[64,-19],[36,-27],[62,-40],
    [33,-82],[60,-101],[6,-99],[-17,-117],[-40,-91],[-54,-107],[-61,-77],
    [-81,-59],[-59,-37],[-80,-4],[-57,27],[-22,64],[-8,76]]) {
    for(let i=0;i<10;i++){
      const x=cx+pick()*16-8,z=cz+pick()*16-8;
      if(paths.some(p=>distance(p,x,z)<4.3) || outskirts.some(([,a,b])=>Math.hypot(x-a,z-b)<10))continue;
      const tree=pick()<.79;
      s.pieces.push({kind:tree?'tree':'rock',id:'outer-'+n++,at:[x,0,z],ground:true,...(tree?{h:3.2+pick()*4.2}:{yaw:pick()*360})});
    }
  }
  s.presentation.trails.structures=s.pieces.slice(start).filter(p=>p.kind==='box'||p.kind==='cyl').map(p=>p.id);
  s.presentation.trails.frontier={mill:[56,44],port:[52,-42],ford:[52,-63],citadel:[10,-115],
    lantern:[52,-90],stars:[-38,-106],pines:[-72,-50]};
}
