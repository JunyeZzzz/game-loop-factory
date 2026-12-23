// Terrain (src/act/terrain.js, docs/22, plan SP.2; P1): an island made of a few features, walked on for
// real. The hero walks up a gentle slope and along a road to a plateau; a cliff is too steep to walk up;
// pieces marked ground stand on the terrain; the physics' ground is the same as the grid's.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { makeTerrain, slopeAt } from '../src/act/terrain.js';
import { buildLevel } from '../src/act/level.js';

await R.init();
const ISLAND = {
  name: 'island', spawn: [0, 0.2, -50], spawnGround: true,
  pieces: [
    { kind: 'terrain', id: 'land', at: [0, 0, 0], size: [160, 160], cell: 2, base: -6, features: [
      { type: 'island', at: [0, 0], r: 60, h: 2, edge: 14 },
      { type: 'plateau', at: [0, 30], size: [30, 20], h: 14, edge: 2 }, // a cliff: 12 m in 2 m
      { type: 'plateau', at: [-30, 0], r: 30, h: 8, edge: 24 }, // a hill: 6 m over 24 m
      { type: 'road', from: [20, 0], to: [20, 24], w: 4 },
    ] },
    { kind: 'box', id: 'crate', at: [-30, 0, 0], size: [1, 1, 1], ground: true },
  ],
};
const go = (x, z) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? {} : { move: [dx / d, dz / d] }; };

test('the grid: an island rises from the sea floor, a cliff is steep, a hill is gentle', () => {
  const t = makeTerrain(ISLAND.pieces[0]);
  assert.ok(t.heightAt(0, -75) < -5, 'far off: the sea floor');
  assert.ok(Math.abs(t.heightAt(0, -30) - 2) < 0.1, 'on the island: its height');
  assert.ok(Math.abs(t.heightAt(0, 30) - 14) < 0.1, 'on the plateau');
  assert.ok(slopeAt(t, 0, 21) > 60, `the cliff is steep (${slopeAt(t, 0, 21).toFixed(0)}°)`);
  assert.ok(slopeAt(t, -30, -15) < 25, `the hill is gentle (${slopeAt(t, -30, -15).toFixed(0)}°)`);
  const L = buildLevel(ISLAND);
  const crate = L.solids.find((s) => s.id === 'crate');
  assert.ok(Math.abs(crate.at[1] - t.heightAt(-30, 0)) < 1e-6, 'a ground piece stands on the terrain');
  assert.ok(Math.abs(L.spawn[1] - (t.heightAt(0, -50) + 0.2)) < 1e-6, 'the spawn too');
});

test('walked for real: up the hill and onto its top; the cliff stops the hero at its foot', () => {
  const sc = makeScene(R, ISLAND);
  run(sc, 0.5);
  assert.ok(sc.ch.grounded, 'stands on the terrain');
  const t = sc.level.terrains[0];
  // the physics' ground is the grid's
  assert.ok(Math.abs(sc.ch.feet[1] - t.heightAt(sc.ch.feet[0], sc.ch.feet[2])) < 0.3, 'feet on the grid (on a slope the body rests on its uphill rim)');
  // up the hill (24 m of slope, 6 m up)
  run(sc, 14, go(-30, -2));
  assert.ok(Math.hypot(sc.ch.feet[0] + 30, sc.ch.feet[2] + 2) < 1.5 && sc.ch.feet[1] > 7.5, `on the hilltop (${sc.ch.feet.map((v) => v.toFixed(1))})`);
  // to the cliff: it cannot walk up 12 m of rock
  run(sc, 16, go(-5, 30));
  assert.ok(sc.ch.feet[1] < 5 && sc.ch.feet[2] < 20, `stopped at the cliff's foot (${sc.ch.feet.map((v) => v.toFixed(1))})`);
});

test('a steep bank is a wall on its own, but a blocked slide between it and another solid has an exit', () => {
  const bank = { kind: 'terrain', at: [0, 0, 0], size: [30, 30], cell: 0.5, base: 0, features: [
    { type: 'plateau', at: [0, 8], size: [20, 10], edge: 1, h: 13 },
    { type: 'road', from: [0, 0], to: [0, 4], w: 6 },
  ] };
  const cliff = makeScene(R, { name: 'bank', pieces: [bank], spawn: [0, 0, -1.5] });
  const climb = run(cliff, 4, t => ({ move: [0, 1], jump: Math.round(t * 60) % 26 < 4 }));
  assert.ok(climb.every(s => s.feet[1] < 2 && s.feet[2] < 0.5), 'no repeated jumps up a bare cliff');
  const corner = makeScene(R, { name: 'bank', spawn: [0, 11.05, 3], pieces: [
    bank, { kind: 'box', at: [0, 0, 1], size: [2, 13, 1] },
  ] });
  run(corner, 1.5);
  assert.ok(corner.ch.braced && corner.ch.anim.pose === 'idle');
  run(corner, 0.75, () => ({ move: [1, 0] }));
  assert.ok(!corner.ch.braced && corner.ch.feet[0] > 1.5, 'clear the end of the wall');
});

test('裁剪覆盖斜路、噪声过渡、旋转铺地和不规则山缘，长路的坡度取改造前的端点',()=>{
  const input={size:[80,60],cell:.5,base:0,features:[
    {type:'plateau',at:[-34,-23],r:6,wobble:.8,h:4,edge:1},
    {type:'plateau',at:[28,20],r:8,h:12,edge:2},
    {type:'flat',at:[-12,9],yaw:45,size:[24,4],edge:1,paint:'stone',h:6},
    {type:'road',from:[-34,-23],to:[28,20],w:3,edge:8}
  ]};
  const land=makeTerrain({...input,noise:{amp:1,scale:4}});
  assert.equal(land.heightAt(-3,-1.5),8);
  assert.equal(land.paintAt(-3,-1.5).path,1);
  assert.equal(land.heightAt(-19,16),6);
  assert.equal(land.paintAt(-19,16).stone,1);
  assert.ok(land.paintAt(-21,18).stone>0);
  assert.equal(land.paintAt(-24,21).stone,0);
  assert.ok(land.heightAt(-2,-1.5)>8);
});
