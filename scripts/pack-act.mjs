// Compact player for static hosts without HTTP compression. Keep the ordinary
// ESM graph for browsers that disallow blob modules or compact archives.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writePack } from './pack-data.mjs';
import { STYLES } from '../src/act/presentation.js';
import { DRAWINGS } from '../src/act/direction.js';
import { build as bundle } from 'esbuild';

const source = name => new URL('../' + name, import.meta.url);
export async function compactPlayer(folder) {
  const clips = JSON.parse(await fs.readFile(path.join(folder, 'anim/ual.json'), 'utf8'));
  const { outputFiles, metafile } = await bundle({
    entryPoints: [fileURLToPath(source('src/act/main.js'))], format: 'esm', target: 'es2022',
    bundle: true, minify: true, write: false, metafile: true, charset: 'utf8',
    define: { __ACT_PACKED__: 'true' },
    banner: { js: 'const __ACT_CLIPS__=' + JSON.stringify(clips) + ';' },
  });
  if (outputFiles.length !== 1 || Object.values(metafile.outputs)[0].imports.length)
    throw Error('试玩压缩包必须包含所有模块');
  // The compatibility distribution carries its own base64 WASM. Move its
  // exact bytes outside the JS parser. Fail the build if its layout changes.
  // Minification can give the decoder a name containing $ as well as letters.
  let wasm;
  const js = outputFiles[0].text.replace(/module_or_path:[$A-Za-z_][$\w]*\.toByteArray\("(AGFzbQ[\w+/=]{100000,})"\)\.buffer/g, (_,source) => {
    if (wasm) throw Error('物理模块不唯一');
    wasm = Buffer.from(source,'base64');
    return 'module_or_path:globalThis[Symbol.for("act.boot")].wasm';
  });
  if (!wasm || !WebAssembly.validate(wasm)) throw Error('请检查物理模块的发行格式');
  const archive = writePack(folder,'runtime.bin',Buffer.concat([wasm,Buffer.from(js)]));
  const mb = (await fs.stat(path.join(folder,archive.file))).size / 1e6;
  const loader = await bundle({
    entryPoints:[fileURLToPath(source('scripts/rehearsal-boot.js'))], format:'esm', target:'es2022',
    bundle:true, minify:true, write:false, charset:'utf8', external:['./main.js'],
    define:{ __ARCHIVE__: JSON.stringify({...archive, wasm:wasm.length, mb:mb.toFixed(2)}) },
  });
  await fs.writeFile(path.join(folder,'boot.js'),loader.outputFiles[0].contents);
  const manifest = path.join(folder,'build.json'), build = JSON.parse(await fs.readFile(manifest));
  build.runtime = {file:archive.file,integrity:archive.integrity};
  build.models = {};
  const models = [
    ...Object.values(STYLES).map(style => style.pack),
    ...DRAWINGS.filter(d => d.id !== 'original').map(d => 'assets/drawing-'+d.id+'.glb'),
  ];
  for (const model of new Set(models)) {
    if (!model) continue;
    build.models[model] = writePack(folder,model+'.bin',await fs.readFile(path.join(folder,model)));
  }
  await fs.writeFile(manifest,JSON.stringify(build,null,2)+'\n');
  const file = path.join(folder, 'index.html');
  const html = await fs.readFile(file, 'utf8');
  // A plain static host uses the digest as its cache key. The platform
  // substitutes its versioned hint in launch.js once it has the stamp.
  const href = archive.file + '?asset=' + encodeURIComponent(archive.integrity.slice(-16));
  const hint = `<link data-player rel="preload" as="fetch" crossorigin="anonymous" fetchpriority="high" href="${href}" integrity="${archive.integrity}">`;
  await fs.writeFile(file,html.replace('<link rel="stylesheet"',hint+'\n  <link rel="stylesheet"')
    .replace('src="main.js"','src="boot.js"'));
  return [archive.file,'boot.js',...Object.values(build.models).map(p=>p.file)];
}
