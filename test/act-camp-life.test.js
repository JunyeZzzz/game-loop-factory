import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {workshop} from '../scripts/daybreak.mjs';
import {watchWithTown} from '../scripts/twilight.mjs';
import {makeScene,run} from '../src/act/sim.js';
import {cleanMeta} from '../src/act/save.js';
import {nextRun} from '../src/act/world.js';
import {checkPets} from '../src/act/crew.js';

await R.init();
const spec=watchWithTown(workshop());
const use=sc=>run(sc,.07,t=>({talk:t<.02}));
const mod=(s,id)=>s.mods.find(m=>m.id===id);
function visit(fn,meta,level=spec){
  const s=makeScene(R,level,{combat:true,meta});
  try {
    run(s,.13);
    return fn(s,id=>mod(s,id),s.world);
  } finally {s.cb.nav.dispose();s.phys.world.free();}
}
const save=(s,next=false)=>cleanMeta(JSON.parse(JSON.stringify(
  next?nextRun(s.world.meta(),spec,{rest:true}).meta:s.world.meta())),{items:s.world.items}).meta;

test('营火只经营地，实物不足不扣费，满级可一起修复受损工事。战时关闭，跨夜读档仍生效',()=>{
  const saved=visit((s,m,w)=>{
    const l=m('line'),g=m('grow'),h=s.cb.hero,base=[h.hpMax,h.dmgMul],gold=w.state.wallet.gold;
    g.point();
    assert.equal(g.choice().service,'camp');
    assert.ok(g.choice().options[0].blocked);g.choose(0);
    assert.equal(w.state.wallet.gold,gold);
    assert.ok(w.bag.give('amber',9));g.choose(0);
    assert.deepEqual(l.readout().guard,{hp:74,hpMax:74});
    assert.equal(w.bag.count('amber'),7);
    assert.equal(w.state.wallet.gold,gold-14);g.choose(0);
    assert.equal(l.durability,90);assert.equal(w.bag.count('amber'),3);
    assert.deepEqual([h.hpMax,h.dmgMul],base);
    assert.equal(g.buy('boost'),false);
    assert.ok(l.build('post1','turret'));
    const tower=l.placements()[0];tower.hp-=11;
    const guard=s.modes.battle.orders.guard;guard.hp-=16;
    g.choose(0);
    assert.equal(tower.hp,tower.hpMax-1);assert.equal(guard.hp,90);
    assert.equal(w.bag.count('amber'),2);g.cancel();
    const meta=save(s,true);
    m('waves').call();g.point();assert.equal(g.choice(),null);
    return meta;
  });
  visit((s,m)=>{assert.equal(m('line').durability,90);assert.equal(m('grow').readout().lv,1);},saved);
});

test('塔独自杀敌不给人物经验。助攻和击倒升级，跨夜只恢复效果一次，装备仍独立',()=>{
  let expected;
  const saved=visit((s,m,w)=>{
    const g=m('grow'),h=s.cb.hero,max=h.hpMax,wave=m('waves');wave.call();run(s,.12);
    const foes=s.cb.foes.filter(f=>f.wave===1&&!f.dormant);
    const down=(f,by,hit=false)=>{
      f.hp=0;f.downBy=by;
      s.cb.events.length=0;
      if(hit)s.cb.events.push({type:'hit',to:f.id,by:'hero'});
      g.step(1/60,{});
    };
    down(foes[0],'tower');assert.equal(g.progress().xp,0);
    down(foes[1],'tower',true);assert.equal(g.progress().xp,foes[1].def.worth/2);
    down(foes[2],'hero');down(foes[3],'hero');
    assert.ok(h.hpMax>max && h.dmgMul>1);
    expected=[h.hpMax,h.dmgMul,g.progress().xp];
    return save(s,true);
  });
  const again=visit((s,m)=>{
    assert.deepEqual([s.cb.hero.hpMax,s.cb.hero.dmgMul,m('grow').progress().xp],expected);
    return save(s);
  },saved);
  visit((s,m)=>assert.deepEqual([s.cb.hero.hpMax,s.cb.hero.dmgMul,m('grow').progress().xp],expected),again);
});

test('守夜训练只强化实际入侵队列，第二夜加盾，第三夜加弩车和斧手，野生伙伴不膨胀',()=>{
  const meta=visit(s=>save(s));
  for(const n of [0,1,2,7]){
    meta.stats.cycle=n;
    visit(s=>{
      const find=t=>s.cb.foes.find(f=>f.type===t);
      assert.equal(find('kind3').hpMax,spec.foeKinds.kind3.hp);
      assert.equal(find('pavise').poiseMax,spec.foeKinds.pavise.poise+(n>=1?3:0));
      assert.equal(find('engine').poiseMax,spec.foeKinds.engine.poise+(n>=2?3:0));
      assert.equal(find('sapper').def.gnaw,spec.foeKinds.sapper.gnaw+(n>=2?2:0));
      assert.equal(find('engine').hpMax,Math.round(spec.foeKinds.engine.hp*(1+.1*Math.min(n,5))));
    },meta);
  }
});

function stun(s,type){
  const f=s.cb.foes.find(f=>f.type===type && f.pet),[x,,z]=f.ch.feet;
  s.ch.teleport([x,s.level.groundAt(x,z+1),z+1],Math.PI);
  run(s,.16);s.cb.strike(f.id,{dmg:100},s.ch.feet);
  assert.ok(f.dazed>0);return f;
}
test('每档收服要按准对应次数。第一按只开始，失手清空，离开或醒来中止，同一个体只入队一次',()=>{
  assert.deepEqual(checkPets(spec),[]);
  for(const [type,hits] of [['kind1',1],['kind3',2],['kind4',3]]){
    visit((s,m,w)=>{
      const p=m('pets'),c=m('catch'),f=stun(s,type);
      assert.equal(p.recruit(f),false);
      use(s);assert.equal(c.meter().need,hits);assert.equal(p.arrival,null);
      use(s);assert.equal(c.meter(),null);assert.ok(!f.dazed && f.hp===f.hpMax && !f.gone);
      assert.equal(w.state.crew.roster.length,0);
      stun(s,type);use(s);assert.ok(c.meter());
      s.ch.teleport([...s.level.spawn]);run(s,.08);assert.equal(c.meter(),null);
      stun(s,type);use(s);
      for(let i=0;i<hits;i++){
        assert.equal(c.meter().hits,i);assert.ok(!f.gone);
        for(let t=0;t<80&&!c.meter()?.ok;t++)run(s,1/60);
        use(s);
      }
      assert.ok(f.gone);assert.equal(p.arrival?.id,'ally:'+f.id);
      assert.equal(w.state.crew.roster.length,1);
      assert.equal(c.meter(),null);assert.equal(c.candidate(),undefined);
    });
  }
  const simple=structuredClone(spec);delete simple.pets.capture;
  visit((s,m)=>{stun(s,'kind3');use(s);assert.ok(m('pets').arrival);},undefined,simple);
});

test('驻守者收回让位、保留伤势、休整回血。读档不自行出场，不会跟随车队或协攻',()=>{
  const saved=visit((s,m,w)=>{
    const p=m('pets'),l=m('line');p.adopt('sprig');
    assert.ok(l.station('sprig','post1'));
    const a=p.actor('sprig');a.hp=5;
    assert.ok(p.store('sprig',true));
    assert.equal(l.garrison().length,0);assert.equal(a.hp,5);assert.equal(a.gone,true);
    assert.equal(p.deployables().length,0);assert.equal(p.recall('sprig'),false);
    assert.ok(l.build('post1','turret'));
    run(s,.65);assert.ok(a.hp>5&&a.hp<a.hpMax);
    const hp=a.hp;
    m('waves').call();run(s,.35);assert.equal(a.hp,hp);
    return save(s,true);
  });
  visit((s,m,w)=>{
    const p=m('pets'),a=p.actor('sprig');
    assert.ok(a.gone && a.hp<a.hpMax);
    const hp=a.hp;assert.ok(p.store('sprig',false));
    assert.ok(!a.gone);assert.equal(a.hp,hp);assert.equal(p.store('sprig',false),false);
    p.useGallery(true);p.open();
    const feed=()=>p.choose(p.choice().options.findIndex(o=>o.role==='care'));
    feed();assert.equal(a.hp,hp);
    w.bag.give('berry',2);feed();assert.equal(w.bag.count('berry'),1);assert.ok(a.hp>hp);
    p.cancel();
  },saved);
});

test('驿站只为受伤者收费，含背包内伙伴。换物、车票和回程不重扣',()=>visit((s,m,w)=>{
  const p=m('pets'),np=m('people'),h=s.cb.hero;
  p.adopt('sprig');p.store('sprig',true);const a=p.actor('sprig');a.hp=4;h.hp=2;
  const gold=w.state.wallet.gold;
  use(s);assert.equal(np.choice().service,'post');
  np.choose(1);assert.equal(a.hp,a.hpMax);assert.equal(h.hp,h.hpMax);
  np.choose(1);np.choose(2);assert.equal(w.state.wallet.gold,gold-5);
  assert.equal(w.bag.count('berry'),0);w.bag.give('amber',1);np.choose(2);
  assert.equal(w.bag.count('amber'),0);assert.equal(w.bag.count('berry'),2);
  np.choose(0);run(s,.1);assert.ok(s.ch.feet[0]>90 && a.gone);
  np.extra().press();run(s,.1);assert.equal(w.state.wallet.gold,gold-13);assert.ok(a.gone);
}));

test('驿站与营建读取相同交货记录，半价与免费车票跨夜保留，不能靠重交获得减免',()=>{
  const saved=visit((s,m,w)=>{
    const camp=m('line').industry,np=m('people');
    w.bag.give('berry',6);w.bag.give('amber',6);
    assert.equal(camp.ship(0),undefined);
    assert.equal(camp.ship(0),'已交货');
    let cash=w.state.wallet.gold;
    use(s);assert.equal(np.choice().options[0].price,'往返 4 金');
    np.choose(0);run(s,.13);np.extra().press();run(s,.14);
    assert.equal(w.state.wallet.gold,cash-4);
    assert.equal(camp.ship(1),undefined);
    return save(s,true);
  });
  visit((s,m,w)=>{
    const cash=w.state.wallet.gold,np=m('people');
    use(s);assert.equal(np.choice().options[0].price,'免费往返');
    np.choose(0);run(s,.13);np.extra().press();run(s,.13);
    assert.equal(w.state.wallet.gold,cash);
  },saved);
});

test('收服倒计时到期后没有残留判定。只简化收服不丢失收放，主动去掉休整也不会藏起旧伙伴',()=>{
  visit((s,m)=>{
    const f=stun(s,'kind4');use(s);assert.ok(m('catch').binding);
    f.dazed=.02;run(s,.08);assert.ok(!m('catch').binding && !f.gone);
  });
  const simple=structuredClone(spec);delete simple.pets.capture;
  const saved=visit((s,m)=>{
    const f=stun(s,'kind3');use(s);
    assert.ok(m('pets').arrival);m('pets').cancel();
    assert.ok(m('pets').store(f.id,true));return save(s);
  },undefined,simple);
  delete simple.pets.care;
  visit((s,m)=>assert.equal(m('pets').actor('wild-kind3').gone,false),saved,simple);
});
