import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import { flowerField } from '../src/act/flower-field.js';
import { DIRECTION, FLOWERS } from '../src/act/direction.js';
import { FIRST_LEVEL, FIRST_STARTERS } from '../src/act/first-example.js';
import { firstGeneration } from '../src/act/first.js';
import { apply } from '../src/act/remake.js';
import { workFile, parseWork } from '../platform/src/works.js';

const asset = name => readFile(new URL('../src/act/assets/' + name, import.meta.url));
const ids = FLOWERS.map(x => x.id);

test('authoring, editing and reopening preserve flowers, gameplay, presentation locks and intentional simplicity', async () => {
  await R.init();
  const part = DIRECTION.find(o => o.id === 'flowers');
  assert.equal(part.pick.default, 'classic');
  assert.deepEqual(part.pick.one.map(o => o.id), ids);
  const { data, text } = FIRST_STARTERS[0];
  const parts = { worldStyle: 'valley', feedback: 'off', flowers: 'mixed', petLook: 'valley' };
  const generated = await firstGeneration(R, text, { answer: () => structuredClone({ ...data, parts }) });
  assert.ifError(generated.why);
  let game = generated.game;
  for (const v of ids) {
    const result = apply(FIRST_LEVEL, game, [{ op: 'part', id: 'flowers', v }]);
    assert.ifError(result.why);
    const file = workFile({ base: FIRST_LEVEL, name: data.title }, result.game, '花草');
    assert.ifError(file.why);
    game = parseWork(file.body).game;
    assert.equal(game.camp.parts.flowers ?? 'classic', v);
    const original = structuredClone(generated.game);
    if (v === 'classic' && !Object.hasOwn(game.camp.parts, 'flowers')) delete original.camp.parts.flowers;
    else original.camp.parts.flowers = v;
    assert.deepEqual(game.camp, original.camp);
  }
  assert.ok(apply(FIRST_LEVEL, game, [{ op: 'part', id: 'flowers', v: 'unknown' }]).why);
});

test('every selected GLB is self-contained, credited, size-bounded and matches its mesh receipt', async () => {
  const receipt = JSON.parse(await asset('flowers.json'));
  assert.equal(receipt.license, 'CC0-1.0');
  const files = [...new Set(FLOWERS.flatMap(o => o.packs))];
  for (const id of files) {
    const name = 'flowers-' + id + '.glb', pack = receipt.packs[name];
    const src = receipt.sources[pack.source];
    assert.ok(src.author && src.page.startsWith('https://') && src.download);
    const data = await asset(name);
    assert.equal(data.length, pack.bytes);
    assert.equal(createHash('sha256').update(data).digest('hex'), pack.sha256);
    assert.equal(data.toString('ascii', 0, 4), 'glTF');
    const doc = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
    assert.ok([...doc.buffers, ...(doc.images || [])].every(o => !o.uri));
    assert.equal(doc.meshes.length, 3);
    assert.deepEqual(doc.meshes.map(m => doc.accessors[m.primitives[0].indices].count / 3), pack.triangles);
    if (id !== 'kenney') {
      assert.equal(doc.images[0].mimeType, 'image/webp');
      assert.equal(doc.materials[0].alphaMode, 'MASK');
    }
  }
  const full = receipt.packs['flowers-gazania.glb'], light = receipt.packs['flowers-light.glb'];
  assert.ok(light.bytes < full.bytes / 2);
  assert.ok(light.triangles.every((n, i) => n < full.triangles[i] / 3));
});

function fakeKit() {
  const scene = new T.Group(), map = new T.Texture();
  map.repeat.set(15, 16);
  for (let i = 0; i < 3; i++) scene.add(new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial({ map })));
  return { scene };
}
function fixture(load, low = false) {
  const data = [];
  for (let i = 0; i < 200; i++) data.push((i % 5) * .13, 0, -1 - i * .03, 1 + i % 2, .75, .4, i / 200);
  for (const tile of [3, 4]) data.push(0, 0, -4, tile, .75, .4, .3);
  data.push(100, 0, -4, 1, .75, .4, .2);
  const items = new T.InstancedInterleavedBuffer(Float32Array.from(data), 7);
  const original = items.array.slice();
  const pixels = new Uint8Array([0, 21, 66, 90]), map = new T.DataTexture(pixels, 1, 1);
  const geo = { instanceCount: items.count };
  const camera = new T.PerspectiveCamera(70, 1.5, .01, 100);
  const root = new T.Group();
  const field = flowerField({ root, time: { value: 0 }, feet: { value: new T.Vector3() },
    flowerBeds: [{ items, geo, map, shade() { pixels[0] = 64; } }] }, low, load);
  return { field, camera, root, pixels, geo, items, original };
}

test('the visible cells share draw calls and a budget, preserve reeds, reuse UV transforms and restore the exact field', async () => {
  for (const low of [true, false]) {
    const calls = [];
    const { field, root, camera, items, geo, pixels, original } = fixture(async p => { calls.push(p); return fakeKit(); }, low);
    await field.select('classic');
    field.frame(camera);
    assert.equal(calls.length, 0);
    await field.select('mixed');
    field.frame(camera);
    assert.ok(field.state.plants > 0 && field.state.plants <= (low ? 44 : 108));
    assert.equal(geo.instanceCount, items.count - 1);
    assert.equal(field.state.triangles, 12 * field.state.plants);
    assert.ok(field.state.calls <= 6);
    assert.equal(root.children[0].material.uniforms.uvTransform.value.elements[0], 15);
    const tiles = Array.from(items.array.slice(0, geo.instanceCount * 7)).filter((_, i) => i % 7 === 3);
    assert.equal(tiles.filter(t => t < 0).length, field.state.plants);
    assert.ok(tiles.includes(3) && tiles.includes(4));
    assert.equal(pixels[0], 64);
    const rev = items.version;
    field.frame(camera);
    assert.equal(items.version, rev);
    camera.position.z = 35;
    camera.updateMatrixWorld();
    field.frame(camera);
    assert.equal(field.state.plants, 0);
    await field.select('light');
    assert.equal(calls.length, 2);
    await field.select('classic');
    assert.equal(geo.instanceCount, items.count);
    assert.deepEqual(items.array, original);
    assert.deepEqual([...pixels], [0, 21, 66, 90]);
    assert.ok(root.children.every(child => !child.visible));
  }
});

test('late or incomplete downloads cannot replace the chosen view, failure permits a fresh retry', async t => {
  t.mock.method(console, 'warn', () => {});
  let complete;
  const slow = new Promise(resolve => { complete = resolve; });
  let broken = true;
  const { field, items, original, camera } = fixture(async p => {
    if (p.includes('kenney')) return slow;
    if (p.includes('gazania') && broken) return { scene: new T.Group() };
    return fakeKit();
  });
  const late = field.select('kenney');
  await field.select('light');
  complete(fakeKit());
  await late;
  field.frame(camera);
  assert.equal(field.state.id, 'light');
  await field.select('gazania');
  assert.equal(field.state.status, 'fallback');
  assert.deepEqual(items.array, original);
  broken = false;
  await field.select('gazania');
  assert.equal(field.state.id, 'gazania');
});

test('both scenes have paired camera samples at both quality levels, with cached downloads', async () => {
  const recorded = async name => readFile(new URL('../docs/data/flowers/' + name, import.meta.url));
  const { results, runtime } = JSON.parse(await recorded('samples.json'));
  assert.match(runtime, /^[a-f0-9]{64}$/);
  assert.deepEqual(results.map(r => r.level + (r.low ? '-low' : '')).sort(), ['companion', 'companion-low', 'motion', 'motion-low']);
  for (const { level, low, summary, downloads, switches } of results) {
    const rows = JSON.parse(await recorded(level + (low ? '-low' : '') + '.json'));
    assert.deepEqual(Object.keys(switches), ids);
    assert.equal(downloads.length, 4);
    assert.deepEqual(summary.map(r => r.id), ids);
    for (const r of summary) {
      assert.ok(r.peakPlants <= (low ? 44 : 108));
      assert.equal(rows[r.id].length, 40);
      assert.equal(Math.max(...rows[r.id].map(s => s[4])), r.peakFlowerTriangles);
    }
    rows.light.forEach((f, i) => {
      const full = rows.gazania[i];
      assert.equal(f[3], full[3]);
      assert.ok(f[4] < full[4] / 3);
    });
  }
  for (const id of ids) for (const suffix of ['.jpg', '-close.jpg']) {
    assert.equal((await recorded(id + suffix)).readUInt16BE(0), 0xffd8);
  }
});
