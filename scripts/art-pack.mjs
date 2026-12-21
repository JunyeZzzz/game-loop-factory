// Rebuild the shipped expedition kit, or optimize an authorized, self-contained GLB into a new file.
// The Node toolchain stays outside the player bundle. No glTF extension decoder required at run time.
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { pack } from 'gltfpack';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { expedition } from './atelier-models.mjs';
import { SLOTS } from '../src/act/artkit.js';

function header(bytes) {
  if (bytes.length < 20 || bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2 ||
      bytes.readUInt32LE(8) !== bytes.length || bytes.toString('ascii', 16, 20) !== 'JSON') throw Error('需要 GLB 2.0');
  const doc = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  if ([...doc.buffers || [], ...doc.images || []].some(x => x.uri)) throw Error('请把外部文件打入 GLB');
  return doc;
}

// Trusted, licensed static inputs for a private export. The source path stays on the build host.
export async function localProps(file) {
  const catalog = JSON.parse(await fs.readFile(file, 'utf8')), props = [];
  for (const [slot, item] of Object.entries(catalog)) {
    if (!Object.hasOwn(SLOTS, slot)) throw Error('未知素材部件 ' + slot);
    for (const k of ['model', 'source', 'license', 'version']) {
      if (typeof item?.[k] !== 'string' || !item[k].trim()) throw Error(slot + ' 缺少 ' + k);
    }
    const raw = await fs.readFile(path.resolve(path.dirname(file), item.model));
    const doc = header(raw);
    if (!doc.meshes?.length || doc.animations?.length || doc.skins?.length ||
        doc.meshes.some(m => m.primitives.some(p => p.targets || (p.mode ?? 4) !== 4)) ||
        doc.images?.some(im => !['image/png', 'image/jpeg'].includes(im.mimeType))) throw Error(slot + ' 需要静态三角网格，贴图限 PNG、JPEG');
    const bytes = await compact(raw);
    const { source, license, version } = item;
    props.push({ slot, bytes, receipt: { source, license, version, bytes: bytes.length } });
  }
  return props;
}

export async function compact(input, { simplify = false } = {}) {
  header(input);
  let output;
  const options = simplify ? ['-si', '0.56'] : [];
  await pack(['-i', 'in.glb', '-o', 'out.glb', '-kn', '-ke', ...options], {
    read(path) { if (path === 'in.glb') return input; throw Error('外部引用'); },
    write(path, data) { if (path !== 'out.glb') throw Error('仅支持单文件'); output = Buffer.from(data); },
  });
  header(output);
  return output;
}

export async function author() {
  // The exporter uses the browser FileReader API even for an in-memory binary.
  const previous = globalThis.FileReader;
  globalThis.FileReader ??= class {
    async readAsArrayBuffer(blob) { this.result = await blob.arrayBuffer(); this.onloadend(); }
  };
  try {
    const kit = expedition();
    kit.userData = { source: 'scripts/atelier-models.mjs', license: 'Apache-2.0', version: 1 };
    return Buffer.from(await new GLTFExporter().parseAsync(kit, { binary: true }));
  } finally {
    if (previous === undefined) delete globalThis.FileReader;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [src, dest, ...more] = process.argv.slice(2);
  if (!!src !== !!dest || more.length) throw Error('node scripts/art-pack.mjs [source.glb new.glb]');
  const input = src ? await fs.readFile(src) : await author();
  const output = await compact(input, { simplify: !src });
  await fs.writeFile(dest || new URL('../src/act/assets/expedition.glb', import.meta.url), output,
    { flag: dest ? 'wx' : 'w' });
  console.log(input.length, '→', output.length, 'bytes', header(output).meshes.length, 'meshes');
}
