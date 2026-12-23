// Distances are in world metres. Both ends may be halfway along a road.
// Only junctions connect roads. Two paths that cross on the map can be
// separated vertically (a bridge, a pass, a wall).
const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
function project(p,a,b) {
  const x=b[0]-a[0], z=b[1]-a[1];
  const t=Math.min(1,Math.max(0,((p[0]-a[0])*x+(p[1]-a[1])*z)/(x*x+z*z||1)));
  return [a[0]+x*t,a[1]+z*t];
}
export function fieldTrail({ nodes, links }, start, end) {
  if(distance(start,end)<8) return [end];
  const points=new Map(Object.entries(nodes)), edges=new Map();
  const connect=(a,b)=>{
    const cost=distance(points.get(a),points.get(b));
    for(const [x,y] of [[a,b],[b,a]]) {
      if(!edges.has(x)) edges.set(x,[]);
      edges.get(x).push([y,cost]);
    }
  };
  for(const [a,b] of links) connect(a,b);
  function attach(id,p) {
    let best=Infinity, leg;
    for(const pair of links) {
      const q=project(p,nodes[pair[0]],nodes[pair[1]]);
      const d=distance(p,q);
      if(d<best) { points.set(id,q);best=d;leg=pair; }
    }
    for(const k of leg) connect(id,k);
    return leg;
  }
  const from=attach(0,start), to=attach(1,end);
  if(from===to) connect(0,1);
  const pending=new Set(points.keys()), cost=new Map([[0,0]]), prev=new Map();
  while(pending.size) {
    let u, d=Infinity;
    for(const k of pending) if(cost.get(k)<d) { d=cost.get(k);u=k; }
    if(u===undefined) return [end];
    if(u===1) break;
    pending.delete(u);
    for(const [v,w] of edges.get(u)) if(d+w<(cost.get(v)??Infinity)) {
      cost.set(v,d+w);prev.set(v,u);
    }
  }
  const stops=[end];
  for(let k=1;k!==undefined;k=prev.get(k)) {
    const q=points.get(k);
    if(distance(q,stops[0])>1.75) stops.unshift(q);
  }
  while(stops.length>1 && distance(stops[0],start)<2.45) stops.shift();
  return stops;
}

// A flag indicates a bearing on dry land. It does not place an actor or
// guarantee the last few metres are traversable.
export function canMark(level,[x,z]) {
  const t=level.terrains[0];
  if(!t || x<t.x0 || z<t.z0 || x>t.x0+(t.nx-1)*t.cell || z>t.z0+(t.nz-1)*t.cell) return false;
  return !level.waters.some(({min,max})=>x>=min[0] && x<=max[0] &&
    z>=min[2] && z<=max[2] && t.heightAt(x,z)<max[1]);
}
