// Record an alternate full run. Read the objective and camera like walkTo;
// steer with mouse drags and keyboard input, without mutating the run.
import assert from 'node:assert/strict';
import { walkTo } from './walk-to.mjs';

export async function revisit({p,area,day,shot,steps,pick,equip}) {
  const {steps:cores,hide}=area.days[day];
  const read=()=>p.evaluate(id=>__act.mods.find(m=>m.id==='things').readout().outings.find(o=>o.id===id),area.id);
  const press=k=>p.keyboard.press(k,{delay:145});
  const map=async()=>{
    await p.locator('canvas.minimap').click();
    await p.locator('.atlas').waitFor({state:'visible'});
    return p.locator('.destinations button').filter({hasText:area.name});
  };
  const walk=async points=>{
    await p.keyboard.down('Shift');
    try{for(const [x,z] of points)await walkTo(p,false,x,z);}
    finally{await p.keyboard.up('Shift');}
    await steps(10);
  };
  const steer=async ([x,z])=>{
    for(let i=0;i<4;i++){
      await p.evaluate(([x,z])=>{
        const a=__act,ray=a.cam.aimRay(),dx=x-ray.from[0],dz=z-ray.from[2];
        const dy=1.24+a.level.groundAt(x,z)-ray.from[1],da=Math.atan2(dx,dz)-a.cam.yaw;
        const yaw=Math.atan2(Math.sin(da),Math.cos(da)), pitch=-Math.atan2(dy,Math.hypot(dx,dz))-a.cam.pitch;
        document.querySelector('canvas:not(.minimap)').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}));
        window.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,movementX:Math.round(-yaw/.0024),movementY:Math.round(pitch/.0024)}));
        window.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,button:0}));
      },[x,z]);
      await steps(9);
    }
  };
  const tag='day-'+(day+1);
  const card=await map();
  assert.ok(await card.isEnabled());
  assert.ok((await card.innerText()).includes(area.days[day].clue));
  await shot(tag+'-routes');
  await card.click();
  await steps(10);
  assert.equal((await read()).progress,0);
  if(await p.evaluate(()=>!!__act.cb.hero.wpn.aim))await equip('近战');
  if(day===1){
    await p.keyboard.down('b');await steps(38);await p.keyboard.up('b');await steps(6);
    assert.ok(await p.evaluate(()=>!!__act.cb.hero.wpn.aim));
  } else await equip('远程',day===2?'hold':'click',tag+'-wheel');
  await walk([[4,-3],[0,-8],[0,-15]]);
  for(const [i,core] of cores.entries()){
    if(!await p.evaluate(()=>__act.cb.readout().aiming)){await press('j');await steps(14);}
    await steer(core);
    assert.equal(await p.evaluate(()=>__act.cb.readout().aimOn),area.id+i);
    await shot(tag+'-aim-'+i);
    const aimed=await p.evaluate(()=>({id:__act.cb.readout().aimOn,idle:__act.cb.hero.act?.idle,step:__act.steps}));
    assert.equal(aimed.id,area.id+i,'reticle still on target at trigger');
    await press('j');
    await steps(12);
    const launched=await p.evaluate(()=>({reload:__act.cb.hero.reloadT,step:__act.steps}));
    console.log('release',aimed,launched);
    assert.ok(launched.reload>0,'trigger actually fired');
    await steps(51);
    assert.equal((await read()).progress,i+1);
    if(i+1<cores.length){
      const half=await map();
      assert.ok((await half.innerText()).includes('1/2'));
      await shot(tag+'-partial');
      await half.click();await steps();
    }
  }
  assert.ok((await read()).ready);
  await equip('近战');
  await walk([[0,-20],hide]);
  const count=()=>p.evaluate(id=>__act.world.bag.count(id),area.item);
  const before=await count();
  await press('f');
  await p.locator('.choice').waitFor({state:'visible'});
  await shot(tag+'-claim');
  assert.equal(await count(),before+area.count);
  await pick('.choice','带收获回营');
  await steps(16);
  assert.ok((await read()).taken);
  const taken=await map();
  assert.ok(await taken.isDisabled());
  await shot(tag+'-returned');
  await pick('.atlas','关闭');await steps(8);
}
