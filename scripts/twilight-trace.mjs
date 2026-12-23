// Observe one uninterrupted night in the existing renderer. No simulation
// hooks, time changes, inventory edits or jumps to a later checkpoint.
export async function startTrace(page, { movement=false }={}) {
  await page.evaluate(movement=>{
    const {scene,camera}=__act.view;
    window.__watchStop?.();
    const old=scene.onAfterRender;
    window.__watchStop=()=>{scene.onAfterRender=old;delete window.__watchStop;};
    const rows=window.__watchTrace=[];
    let before;
    scene.onAfterRender=function(renderer,s,c,...etc){
      old?.call(this,renderer,s,c,...etc);
      if(c!==camera)return;
      const now=performance.now();
      const {render:r,memory:m}=renderer.info;
      if(before && rows.length<6000){
        const arrows=__act.cb.arrows.filter(a=>!a.done && a.stuck<0);
        const shooting=new Set(arrows.filter(a=>a.from.side==='world').map(a=>a.from.id));
        rows.push([Math.round(now-before),r.calls,r.triangles,m.geometries,m.textures,
          arrows.length,shooting.size,__act.steps,Math.round(performance.memory?.usedJSHeapSize/1048576)||0]);
        if(movement) rows.at(-1).push(__act.cb.hero.hp,...__act.ch.feet);
      }
      before=now;
    };
  },movement);
}

export async function endTrace(page) {
  const rows=await page.evaluate(()=>{window.__watchStop();return window.__watchTrace;});
  const stats=records=>{
    if(!records.length)return null;
    const q=(col,p=.5)=>records.map(r=>r[col]).sort((a,b)=>a-b)[Math.floor((records.length-1)*p)];
    return {n:records.length,ms:q(0),p95:q(0,.95),calls:q(1),triangles:q(2),geometries:q(3),textures:q(4)};
  };
  return {all:stats(rows),volley:stats(rows.filter(row=>row[6]>=3)),
    peakShooters:Math.max(...rows.map(row=>row[6])),peakArrows:Math.max(...rows.map(row=>row[5])),
    columns:['ms','calls','triangles','geometries','textures','arrows','towersWithLiveArrows','step','heapMB',...(rows[0]?.length>9?['hp','x','y','z']:[])],rows};
}
