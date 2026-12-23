// Use the same game data without a renderer. Track actual launches/contacts
// through three dawns, including the saved fortifications and companion.
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { workshop } from './daybreak.mjs';
import { twilight } from './twilight.mjs';
import { makeScene,run } from '../src/act/sim.js';
import { nextRun } from '../src/act/world.js';
import { cleanMeta } from '../src/act/save.js';
await R.init();
const spec=twilight(workshop());
let meta,survivors;
for(let day=1;day<=3;day++){
  const sc=makeScene(R,spec,{combat:true,meta});
  try{
    const mod=id=>sc.mods.find(m=>m.id===id);
    const line=mod('line'),waves=mod('waves'),field=mod('field'),pets=mod('pets'),people=mod('people');
    const ground=(x,z)=>[x,sc.level.groundAt(x,z),z];
    const move=(x,z)=>{
        for(let i=0;i<65;i++){
            const dx=x-sc.ch.feet[0],dz=z-sc.ch.feet[2],d=Math.hypot(dx,dz);
            if(d<.17)break;
            run(sc,.05,()=>({move:[dx/d,dz/d]}));
        }
        run(sc,.13);
        assert.ok(Math.hypot(sc.ch.feet[0]-x,sc.ch.feet[2]-z)<.65,'walk '+sc.ch.feet+' to '+x+','+z);
    };
    const use=()=>run(sc,.1,t=>({talk:t<.03}));
    const pick=label=>{
        const i=people.choice()?.options.findIndex(o=>o.name.includes(label));
        assert.ok(i>=0,label);
        people.choose(i);
        run(sc,.3);
    };
    run(sc,.3);
    if(survivors)assert.deepEqual(line.readout().put.map(p=>[p.kind,p.at[0],p.at[2]]),survivors);
    if(day===1){
        use();pick('往返');move(106,1.62);use();pick('草灵');
        people.extra().press();run(sc,.3);
    }
    const pet=pets.readout().roster[0];
    assert.ok(pet && !pet.post);
    move(6.3,5.1);move(5.65,9.9);move(4.32,10.86);
    use();assert.equal(field.held?.id,'cut');
    move(1.6,10.65);use();assert.ok(!field.held);
    const rock=field.readout().cargo.find(q=>q.id==='cut').at;
    const path=sc.cb.nav.for(sc.ch.T).path(ground(rock[0],7),ground(rock[0],15));
    assert.ok(path.reached && path.points.some(p=>Math.abs(p[0]-rock[0])>.65));
    move(5.5,10.2);move(5.6,5.25);
    const post=day===2?'post5':'post2';
    assert.ok(line.station(pet.id,post));
    if(day===1){
        assert.ok(line.build('post6','turret'));
        assert.ok(line.buildAt(ground(0,7.5),'tar'));
    }else if(day===2){
        assert.ok(line.build('post3','ballista'));
        assert.ok(line.build('post7','ballista'));
    }else{
        assert.ok(line.buildAt(ground(0,4.1),'oil'));
        assert.ok(line.build('watch-3','ballista'));
    }
    assert.ok(field.buy('water'));
    field.open(true);field.choose(field.choice().options.findIndex(o=>o.mark==='water'));
    field.pointAt(ground(0,day===3?10.8:8.5));run(sc,.5);
    assert.ok(field.readout().pools.some(p=>p.kind==='ice'));
    const hit=new Set(),arrows=new Set();
    let lostTowers=0,salvos=0,fortHits=0;
    for(let i=1;i<=3;i++){
        // Refill the exposed approaches after assaults. Pay from this run's
        // earnings and defend the other lanes while the companion holds north.
        sc.modes.set('top');assert.ok(sc.modes.setAssist(true));
        if(day===2 && i===2 || day===3 && i!==2)assert.ok(line.build('post6','turret'));
        if(day===3 && i>1)assert.ok(line.build('post3','ballista'));
        assert.ok(waves.call());
        for(let j=0;j<150 && !line.lost && !waves.intermission && !waves.held;j++){
            for(const frame of run(sc,.5)) for(const e of frame.mods){
                if(e.type==='broken')lostTowers++;
                if(e.type==='salvo')salvos++;
                if(e.type==='siege-hit')fortHits++;
                if(e.mod==='line' && e.type==='shot'){
                    assert.ok(e.elapsed>0);
                    hit.add(e.by);
                    assert.ok(e.projectile && !arrows.has(e.projectile));
                    arrows.add(e.projectile);
                }
            }
        }
        assert.ok(!line.lost && (i===3?waves.held:waves.intermission));
        if(day===1 && i===2)assert.ok(line.build('post1','ballista'));
        if(day===2 && i===1)assert.ok(line.build('watch-1','ballista'));
    }
    assert.ok(hit.size>=2,'多座弩塔都要有真实命中');
    const friend=pets.readout().roster[0];
    assert.ok(friend.post===post && friend.hits>0);
    survivors=line.readout().put.map(p=>[p.kind,p.at[0],p.at[2]]);
    assert.ok(lostTowers && salvos && survivors.length);
    console.log(JSON.stringify({day,post,stone:rock,lostTowers,salvos,fortHits,guard:line.readout().guard.hp,companionHits:friend.hits,towersWithHits:[...hit],contacts:arrows.size}));
    const saved=nextRun(sc.world.meta(),spec,{rest:true}).meta;
    meta=cleanMeta(JSON.parse(JSON.stringify(saved)),{items:sc.world.items}).meta;
    assert.equal(meta.stats.cycle,day);
  }finally{sc.cb.nav.dispose();sc.phys.world.free();}
}
