import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { author, compact } from '../scripts/art-pack.mjs';
import { digest } from '../scripts/review-receipt.mjs';
import { partsOf, costume, clearance, furnish, replaceSlot } from '../src/act/artkit.js';
import { LOOKS } from '../src/act/looks.js';
import { STYLES } from '../src/act/presentation.js';
import { landscape } from '../src/act/artworld.js';
import { buildLevel } from '../src/act/level.js';
import { createRig } from '../src/act/rig.js';
import { dressFigure } from '../src/act/gear.js';
import { loadLibrary } from '../src/act/clips.js';

const bytes = name => fs.readFileSync(new URL('../' + name, import.meta.url));
const read = name => JSON.parse(bytes(name));
const packed = bytes('src/act/' + STYLES.valley.pack);
const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(packed).buffer, '');
const kit = partsOf(scene);
const field = read('docs/data/acceptance/retry/again.glf.json').game.camp;
const { pieces } = read('docs/data/art/shore.json');

test('both control traces match the dressed work and keep a real miss, the wait cue and restored progress', () => {
  const game = read('docs/data/acceptance/retry/again.glf.json').game;
  game.camp.presentation = { style: 'valley', pieces };
  for (const device of ['desktop', 'touch']) {
    const trace = read('docs/data/art/valley/' + device + '.json');
    assert.equal(trace.device, device);
    assert.equal(trace.fingerprint, digest(game));
    assert.ok(trace.firstHits.length && trace.secondHits.length);
    assert.equal(trace.woke.dazed, false);
    assert.equal(trace.woke.hp, trace.spawn.hp);
    const id = trace.first.team[0].id;
    assert.ok(trace.appearance.some(e => e.id === id && e.state === 'awake'));
    assert.ok(trace.appearance.some(e => e.id === id && e.state === 'dazed' && /捉 [1-4]秒/.test(e.label)));
    const orders = trace.appearance.filter(e => e.id === 'ally:' + id);
    assert.deepEqual(orders.filter(e => e.label === '等候').map(e => e.style), ['valley', 'snow', 'valley']);
    assert.equal(orders.at(-1).label, '跟随');
    assert.ok(trace.separation > 3 && trace.drift < 0.05);
    for (const k of ['team', 'equip', 'gold', 'stamina', 'tea', 'opened']) assert.deepEqual(trace.reopened[k], trace.worn[k]);
  }
});

test('one named, self-contained kit is reproducible, licensed and smaller than its source', async () => {
  assert.equal(scene.userData.license, 'Apache-2.0');
  assert.ok(bytes(scene.userData.source).length);
  const raw = await author();
  const next = await compact(raw, { simplify: true });
  assert.ok(next.equals(packed), 'run node scripts/art-pack.mjs');
  assert.ok(packed.length < raw.length * 0.45);
  await assert.rejects(compact(Buffer.from('not a model')), /GLB/);
  for (const id of ['broadleaf', 'maple', 'panel', 'eaves', 'lantern', 'lid', 'trunk', 'resident_Head', 'cask', 'post', 'wagon', 'boulder', 'thicket']) assert.ok(kit[id]);
  for (const m of Object.values(kit)) assert.ok(m.matrixWorld.elements.every(Number.isFinite));
});

test('arrival after animation uses the original pose. A missing joint restores a complete mannequin. Gear and hit cues survive', () => {
  const rig = createRig(loadLibrary(read('src/act/anim/ual.json')), { weapon: 'blade' });
  const dress = costume(rig);
  rig.B('Head').rotateY(0.94); rig.root.position.set(7, 2, 10); rig.root.updateMatrixWorld(true);
  const weapon = rig.inHand.matrixWorld.clone(), count = rig.mats.length;
  assert.ok(dress(kit));
  assert.ok(rig.bodyMeshes.every(m => !m.visible));
  const cap = rig.B('Head').children.find(m => m.isMesh && m.visible);
  assert.ok(cap); assert.equal(rig.mats.at(-1), cap.material);
  rig.root.updateMatrixWorld(true);
  assert.ok(new T.Box3().setFromObject(cap).getCenter(new T.Vector3()).distanceTo(rig.B('Head').getWorldPosition(new T.Vector3())) < 0.6);
  assert.equal(dress({ ...kit, calf_l: null }), false);
  assert.ok(!cap.visible && rig.bodyMeshes.every(m => m.visible));
  dress(kit); dress(null); dress(kit);
  assert.equal(rig.mats.length, count + 1);
  assert.ok(rig.inHand.visible && rig.onBack.visible);
  rig.root.updateMatrixWorld(true);
  assert.deepEqual(rig.inHand.matrixWorld, weapon);
});

test('kit follows two different terrains and room doors, even without a piece list. Unavailable parts retain fallback', () => {
  for (const [spec, roles] of [[field, pieces], [read('src/act/levels/waypost.json'), undefined]]) {
    const l = buildLevel(structuredClone(spec));
    const solids = l.solids.slice(), heights = l.terrains[0].h.slice();
    const make = parts => {
      const a = landscape(l, STYLES.valley, roles, parts);
      furnish(a, parts, l, roles);
      return a;
    };
    const set = make(kit);
    const trees = set.root.children.find(m => m.isInstancedMesh && m.geometry === kit.broadleaf.geometry);
    assert.equal(trees.count, l.props.filter(p => p.kind === 'tree').length);
    for (const prop of l.props) {
      if (['barrels', 'cart', 'fence', 'tree', 'rock', 'bush', 'lantern', 'crates'].includes(prop.kind)) {
        assert.ok(set.propIds.has(prop.id), prop.kind);
      }
    }
    const roof = l.rooms[0].roof[0];
    const count = () => set.root.children.filter(m => m.geometry === kit.eaves.geometry && m.visible).length;
    assert.ok(count() > 0);
    const n = count();
    set.fade(roof, 0); assert.equal(count(), n - 1);
    set.fade(roof, 1); assert.equal(count(), n);
    const partial = make({ ...kit, eaves: null, panel: null, broadleaf: null });
    assert.ok(![...partial.replacements].some(s => s.fn === 'roof' || s.fn === 'wall'));
    assert.ok(partial.root.children[0].geometry.attributes.position.count > set.root.children[0].geometry.attributes.position.count);
    assert.deepEqual(l.solids, solids); assert.deepEqual(l.terrains[0].h, heights);
  }
});

test('costumes fit their gear without moving any sockets or the held weapon', () => {
  const rig = createRig(loadLibrary(read('src/act/anim/ual.json')), { weapon: 'blade' });
  const gear = dressFigure(rig);
  const worn = Object.fromEntries([['weapon', 'blade'], ['body', 'vest'], ['charm', 'charm']]
    .map(([slot, id]) => [slot, { ...LOOKS[id], id }]));
  const at = () => {
    rig.root.updateMatrixWorld(true);
    return Object.fromEntries(Object.entries(gear.sockets).map(([k, g]) => [k, g.matrixWorld.toArray()]));
  };
  gear.wear(worn);
  const before = at(), grip = rig.inHand.children[0].matrixWorld.toArray(), edge = rig.edge;
  for (const fit of [clearance, clearance, undefined, clearance, undefined]) {
    gear.wear(worn, undefined, fit);
    assert.deepEqual(at(), before);
    assert.deepEqual(rig.inHand.children[0].matrixWorld.toArray(), grip);
    assert.equal(rig.edge, edge);
    assert.equal(rig.onBack.children[0].position.z, fit ? 0.217 : 0);
    assert.equal(gear.sockets.chest.children[0].scale.z, fit ? 1.23 : 1);
    assert.equal(gear.sockets.hip.children[0].position.x, fit ? 0.082 : 0);
  }
});

test('authorized static overrides keep materials, pivot and count. Bad or absent replacements leave the kit intact', async () => {
  const level = buildLevel(structuredClone(field));
  const a = landscape(level, STYLES.valley, pieces, kit);
  a.kit = kit;
  furnish(a, kit, level, pieces);
  const original = a.batches.get(kit.broadleaf).group;
  const missing = async () => { throw Error('broken'); };
  assert.equal(await replaceSlot(a, '../tree', missing), false);
  assert.equal(await replaceSlot(a, 'barrel', missing), false);
  await assert.rejects(replaceSlot(a, 'tree', missing), /broken/);
  assert.equal(original.visible, true);
  const source = new T.Group(), paint = new T.MeshStandardMaterial({ color: '#ef8831' });
  const obj = new T.Mesh(new T.BoxGeometry(2, 6, 2), paint);
  obj.position.set(9, 13, -4); source.add(obj);
  const bounds = { min: [8, 10, -5], max: [10, 16, -3] };
  assert.ok(await replaceSlot(a, 'tree', async path => {
    assert.equal(path, 'assets/kit-tree.glb');
    return { scene: source, bounds };
  }));
  const [batch] = a.root.getObjectByName('kit-tree').children;
  assert.equal(original.visible, false);
  assert.equal(batch.material, paint);
  assert.equal(batch.count, 17);
  const matrix = new T.Matrix4();
  batch.getMatrixAt(0, matrix);
  const p = level.props.find(p => p.kind === 'tree');
  const anchor = new T.Vector3(0, -3, 0).applyMatrix4(matrix);
  assert.ok(anchor.distanceTo(new T.Vector3(...p.at)) < 1e-5);
  assert.ok(a.batches.get(kit.lantern).group.visible);
});

test('远处房屋按需装卸，回头仍可淡出屋顶，未释放共享素材或移动碰撞',()=>{
  const level=buildLevel(structuredClone(field));
  const a=landscape(level,STYLES.valley,pieces,kit);
  a.stream=true;
  const solids=level.solids.slice();
  furnish(a,kit,level,pieces);
  assert.equal(a.roofCount(),0);
  const [id]=level.rooms[0].roof;
  const eye=new T.Vector3().fromArray(level.solids.find(s=>s.id===id).at);
  const distant=new T.Vector3(900,50,900);
  const n=a.root.children.length;
  let sharedFreed=0, previous;
  const disposed=()=>sharedFreed++;
  kit.panel.geometry.addEventListener('dispose',disposed);
  try {
    for(let i=0;i<3;i++){
      a.houses(eye,67);a.houses(eye,67);
      assert.ok(a.roofCount()>0);
      const children=[];
      a.root.traverse(o=>{if(o.geometry===kit.eaves.geometry)children.push(o);});
      assert.equal(children.length,a.roofCount());
      if (previous) assert.ok(children.every(m=>previous.has(m.material)));
      previous=new Set(children.map(m=>m.material));
      assert.equal(previous.size,children.length);
      assert.ok(children.every(m=>m.material.opacity===1 && m.material.depthWrite));
      a.fade(id,0);
      assert.equal(children.filter(m=>!m.visible).length,1);
      a.spin?.(.04);
      a.fade(id,1);
      assert.ok(children.every(m=>m.visible));
      a.fade(id,.1); // leaving a room mid-fade cannot dim a different roof
      a.houses(distant,67);
      assert.equal(a.roofCount(),0);
      assert.equal(a.root.children.length,n);
    }
    assert.deepEqual(level.solids,solids);
    assert.equal(sharedFreed,0);
  } finally {kit.panel.geometry.removeEventListener('dispose',disposed);}
});
