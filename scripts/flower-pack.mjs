// Offline only. Sources, versions and exact input layout in docs/32 and flowers.json.
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { pack } from 'gltfpack';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const root = process.argv[2];
if (!root) throw Error('node scripts/flower-pack.mjs <unpacked directory>');
const out = new URL('../src/act/assets/', import.meta.url);
const sha256 = data => createHash('sha256').update(data).digest('hex');
const receipt = {
  license: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/',
  sources: {
    kenney: { title: 'Nature Kit 2.1', author: 'Kenney', page: 'https://opengameart.org/content/nature-kit',
      download: 'https://opengameart.org/sites/default/files/Nature%20Kit%20%282.1%29.zip' },
    ursinia: { title: 'Flower Ursinia', author: 'Rico Cilliers, Jenelle van Heerden', page: 'https://polyhaven.com/a/flower_ursinia',
      download: 'https://api.polyhaven.com/files/flower_ursinia', terms: 'https://polyhaven.com/license' },
    gazania: { title: 'Flower Gazania', author: 'James Ray Cock, Jenelle van Heerden', page: 'https://polyhaven.com/a/flower_gazania',
      download: 'https://api.polyhaven.com/files/flower_gazania', terms: 'https://polyhaven.com/license' },
  },
  inputs: {}, packs: {},
};
async function read(file) {
  const raw = await fs.readFile(path.join(root, file));
  receipt.inputs[file] = sha256(raw);
  return raw;
}
async function write(id, source, files, options = []) {
  const name = 'flowers-' + id + '.glb';
  let bytes;
  await pack(['-i', Object.keys(files)[0], '-o', name, '-kn', ...options], {
    read: p => files[p], write(p, data) { if (p !== name) throw Error(p); bytes = Buffer.from(data); },
  });
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  if (doc.images?.some(x => x.uri)) throw Error('External texture');
  const triangles = doc.meshes.map(m => m.primitives.reduce((n, p) => n + doc.accessors[p.indices].count / 3, 0));
  receipt.packs[name] = { source, options, triangles, bytes: bytes.length, sha256: sha256(bytes) };
  console.log(name, bytes.length, triangles, doc.images?.[0]?.mimeType);
  await fs.writeFile(new URL(name, out), bytes);
}

// One vertex-colour mesh per shape, including stems. Convert the palette from sRGB.
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) { this.result = await blob.arrayBuffer(); this.onloadend(); }
};
const group = new T.Group(), paint = new T.MeshBasicMaterial({ vertexColors: true });
for (const name of ['purpleB', 'redA', 'yellowC']) {
  const data = await read('Models/GLTF format/flower_' + name + '.glb');
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, '');
  scene.updateMatrixWorld();
  const parts = [];
  scene.traverse(m => {
    if (!m.isMesh) return;
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    const color = m.material.name === 'grass' ? new T.Color('#77b841') : m.material.color.clone().convertSRGBToLinear();
    for (const a of Object.keys(g.attributes)) if (!['normal', 'position'].includes(a)) g.deleteAttribute(a);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    g.setAttribute('color', new T.BufferAttribute(colors, 3));
    parts.push(g);
  });
  const flower = new T.Mesh(mergeGeometries(parts), paint);
  flower.name = name;
  group.add(flower);
}
const raw = await new GLTFExporter().parseAsync(group, { binary: true });
await write('kenney', 'kenney', { 'kit.glb': Buffer.from(raw) });

// Three clumps per species. PH distributes opacity separately from the JPEG in the glTF.
async function flowers(name, selection, versions) {
  const base = 'flower_' + name, dir = base + '/';
  const doc = JSON.parse(await read(dir + base + '.gltf'));
  const tex = doc.images[1].uri, bin = doc.buffers[0].uri;
  doc.nodes = selection.map(i => doc.nodes[i]);
  doc.scenes[0].nodes = doc.nodes.map((_, i) => i);
  for (const node of doc.nodes) delete node.translation;
  doc.materials = [{ doubleSided: true, alphaMode: 'MASK', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 } }];
  doc.images = [{ uri: 'flower.webp', mimeType: 'image/webp' }];
  doc.textures = [{ sampler: 0, extensions: { EXT_texture_webp: { source: 0 } } }];
  doc.extensionsUsed = doc.extensionsRequired = ['EXT_texture_webp'];
  for (const m of doc.meshes) for (const { attributes } of m.primitives) {
    delete attributes.COLOR_0;
    delete attributes.COLOR_1;
  }
  const alpha = 'textures/' + base + '_alpha_1k.png';
  await read(dir + alpha);
  const files = { 'in.gltf': Buffer.from(JSON.stringify(doc)), [bin]: await read(dir + bin) };
  const input = await read(dir + tex);
  for (const [id, pixels, ratio] of versions) {
    files['flower.webp'] = execFileSync('convert', ['jpeg:-', path.resolve(root, dir, alpha), '-alpha', 'off',
      '-compose', 'CopyOpacity', '-composite', '-resize', pixels + 'x' + pixels, '-strip', '-quality', '88', 'webp:-'], { input });
    await write(id, name, files, ratio ? ['-si', ratio, '-se', '0.04', '-sp'] : []);
    receipt.packs['flowers-' + id + '.glb'].texture = pixels;
  }
}
await flowers('gazania', [3, 6, 5], [['gazania', 1024], ['light', 512, '0.28']]);
await flowers('ursinia', [2, 1, 0], [['ursinia', 512, '0.14']]);
await fs.writeFile(new URL('flowers.json', out), JSON.stringify(receipt, null, 2) + '\n');
