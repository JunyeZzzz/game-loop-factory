// SU.41. Use independent level ids and saves. Only the fixture builder knows which
// maps or actors these are. No teleport, automated combat or artificial win.
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { build as bundle } from 'esbuild';
import { digest } from './review-receipt.mjs';

const source = name => new URL('../' + name, import.meta.url);
const read = async name => JSON.parse(await fs.readFile(source(name), 'utf8'));
export async function rehearsals() {
  const companion = (await read('docs/data/acceptance/retry/again.glf.json')).game.camp;
  const { pieces } = await read('docs/data/art/shore.json');
  companion.presentation = { style: 'valley', pieces, cues: true };
  const motion = structuredClone(companion);
  motion.name = motion.title = '赤枫林 · 试刀';
  motion.about = '在林间跑动转身，跳过草坡，接近焰尾兽再出刀。留意挥空和命中时的差别。';
  motion.keep = false;
  delete motion.pets;
  motion.plays = [];
  motion.spawn = [-14, 0, -7];
  motion.views = { start: { ...motion.views.east, at: motion.spawn } };
  motion.pieces = motion.pieces.filter(p => p.kind !== 'foe');
  // Leave headroom on both sides of the opening turn. Move trunk and canopy
  // together, keeping their colliders and the original jump rules intact.
  for (const p of motion.pieces) if (['pine9', 'pine9-crown'].includes(p.id)) p.at[0] -= 4;
  motion.pieces.push({ kind: 'foe', type: 'ember', id: 'spar', at: [-14, 0, 1], yaw: 180, ground: true });

  const defense = await read('src/act/levels/snowpost.json');
  defense.name = defense.title = '雪夜驿站 · 守炉';
  defense.about = '沿冰道布防，守住两波雪滚子。炉火的余量和下一夜的强化由本局结果决定。';
  defense.views = { start: defense.views.start, mid: defense.views.mid };
  defense.presentation = { style: 'valley', cues: true };
  // Keep subsequent nights in the independent save, even after the third win.
  delete defense.grow.next;
  defense.progression = defense.progression.filter(id => id !== 'next');
  defense.waves = { ...defense.waves, manual: true, gap: 3, flag: 'held:watch' };
  defense.line.lanes = [{ id: 'mid', path: [[0, 4], [-2, -6], [0, -24]] }];
  defense.pieces = defense.pieces.filter(p => p.kind !== 'foe' && (p.kind !== 'post' || p.id.startsWith('yard-')));
  // Dress the edges of the smaller courtyard. Leave approach, build pads and spawn clear.
  for (const side of [-1, 1]) {
    for (const [i, [x, z, h]] of [[11, -4, 6], [14, -8, 5], [11, -15, 4], [12, -26, 6], [8, -30, 4], [6, -34, 5]].entries()) {
      defense.pieces.push({ kind: 'tree', id: 'edge-' + side + '-' + i, at: [x * side, 0, z], h, ground: true });
    }
    for (const z of [-9, -26]) defense.pieces.push({ kind: 'lantern', id: 'beacon-' + side + z, at: [side * 4.4, 0, z], ground: true });
  }
  const turret = defense.line.builds.find(t => t.id === 'crossbow');
  turret.parts.push(
    { shape: 'cyl', size: [1.65, 0.24], at: [0, 0.12, 0], color: '#364456' },
    { shape: 'box', size: [1.1, 0.48, 1.1], at: [0, 0.65, 0], color: '#235d65' },
    ...[0.35, 1.12].map(y => ({ shape: 'box', size: [1.17, 0.14, 1.17], at: [0, y, 0], color: '#f4ad4a' })),
    { shape: 'box', size: [0.24, 0.21, 1.56], at: [0, 1.58, 0], color: '#73322d', role: 'aim' },
    { shape: 'ball', size: [0.36], at: [0, 1.75, 0], color: '#ffd060', role: 'aim' },
  );
  for (const [index, wave] of [1, 2, 2].entries()) {
    defense.pieces.push({ kind: 'foe', type: 'snowball', lane: 'mid', id: 'rush-' + index,
      at: [index === 2 ? -1 : 1, 0, index === 2 ? 10 : 4], yaw: 180, ground: true, watch: false, wave });
  }
  return { motion, companion, defense };
}

// SU.49. Use the default blade and the same controller as any authored work.
export function footing() {
  const spawn = [0, 0, -8];
  return {
    name: '白模动作场', title: '试刀与跳坡', spawn, spawnYaw: 0, killY: -20,
    views: {
      start: { at: spawn, yaw: 0, name: '跑步出刀' },
      incline: { at: [0, 0, -1.5], yaw: 0, name: '连续跳坡' },
      corner: { at: [8, 9.52, 7.5], yaw: 0, name: '滑坡遇阻', pitch: 32 },
    },
    pieces: [
      { kind: 'box', at: [0, -1, 0], size: [48, 1, 45] },
      { kind: 'ramp', at: [0, 0, 2], size: [4, 4.77, 4], label: '50°' },
      { kind: 'box', at: [0, 0, 6], size: [4, 4.77, 4] },
      { kind: 'ramp', at: [-6, 0, 2], size: [4, 6.93, 4], label: '60°' },
      { kind: 'box', at: [-6, 0, 6], size: [4, 6.93, 4] },
      { kind: 'ramp', at: [8, 0, 5], size: [4, 11.9, 10] },
      { kind: 'box', at: [8, 0, 3], size: [2, 5.7, 1] },
      { kind: 'box', at: [8, 0, 12], size: [4, 11.9, 4] },
      { kind: 'foe', type: 'dummy', at: [-4, 0, -3], yaw: 180, id: 'post' },
    ],
  };
}

// These pages are often served without HTTP compression. The archive uses the
// very same installed libraries, including both embedded WebAssembly modules.
// Studio releases keep their own versioned entry and shared vendor cache.
async function compactRehearsal(folder) {
  const { outputFiles, metafile } = await bundle({
    entryPoints: [fileURLToPath(source('src/act/main.js'))], format: 'esm', target: 'es2022',
    bundle: true, minify: true, write: false, metafile: true, charset: 'utf8',
  });
  if (outputFiles.length !== 1 || Object.values(metafile.outputs)[0].imports.length)
    throw Error('试玩压缩包必须包含所有模块');
  const archive = gzipSync(outputFiles[0].contents, { level: 9 });
  const integrity = 'sha384-' + createHash('sha384').update(archive).digest('base64');
  const loader = await fs.readFile(source('scripts/rehearsal-boot.js'), 'utf8');
  await fs.writeFile(path.join(folder, 'runtime.bin'), archive);
  await fs.writeFile(path.join(folder, 'boot.js'), loader.replace('ARCHIVE_INTEGRITY', integrity));
  const file = path.join(folder, 'index.html');
  const html = await fs.readFile(file, 'utf8');
  await fs.writeFile(file, html.replace('src="main.js"', 'src="boot.js"').replace('</head>',
    '  <link rel="preload" as="fetch" crossorigin href="anim/ual.json">\n</head>'));
}

export async function runtimeId(folder) {
  const files = (await fs.readdir(folder, { recursive: true })).map(n => n.replaceAll('\\', '/')).filter(name =>
    !name.startsWith('levels/') && /\.(m?js|css|html|glb|gltf|bin|json|wasm)$/.test(name) && name !== 'build.json').sort();
  return digest(await Promise.all(files.map(async f => [f, digest((await fs.readFile(path.join(folder, f))).toString('base64'))])));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const target = process.argv[2];
  if (!target) throw Error('请给一个新目录');
  await fs.mkdir(target);
  await fs.copyFile(source('scripts/scene-index.html'), path.join(target, 'index.html'));
  const folder = path.join(path.resolve(target), 'play');
  execFileSync(process.execPath, [fileURLToPath(source('scripts/act-bundle.mjs')), folder, '--start=companion']);
  await compactRehearsal(folder);
  await fs.writeFile(path.join(folder, 'levels/footing.json'), JSON.stringify(footing()), { flag: 'wx' });
  for (const [id, level] of Object.entries(await rehearsals())) {
    await fs.copyFile(source('docs/data/craft/' + id + '.jpg'), path.join(target, id + '.jpg'));
    await fs.writeFile(path.join(folder, 'levels', id + '.json'), JSON.stringify(level), { flag: 'wx' });
  }
  const file = path.join(folder, 'build.json');
  const build = JSON.parse(await fs.readFile(file, 'utf8'));
  build.runtime = await runtimeId(folder);
  await fs.writeFile(file, JSON.stringify(build, null, 2) + '\n');
  console.log('三段独立试玩', build.runtime);
}
