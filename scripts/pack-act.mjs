// Compact player for static hosts without HTTP compression. Keep the ordinary
// ESM graph for browsers that disallow blob modules or gzip streams.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { build as bundle } from 'esbuild';

const source = name => new URL('../' + name, import.meta.url);
export async function compactPlayer(folder) {
  const clips = JSON.parse(await fs.readFile(path.join(folder, 'anim/ual.json'), 'utf8'));
  const { outputFiles, metafile } = await bundle({
    entryPoints: [fileURLToPath(source('src/act/main.js'))], format: 'esm', target: 'es2022',
    bundle: true, minify: true, write: false, metafile: true, charset: 'utf8',
    banner: { js: 'const __ACT_CLIPS__=' + JSON.stringify(clips) + ';' },
  });
  if (outputFiles.length !== 1 || Object.values(metafile.outputs)[0].imports.length)
    throw Error('试玩压缩包必须包含所有模块');
  const archive = gzipSync(outputFiles[0].contents, { level: 9 });
  const integrity = 'sha384-' + createHash('sha384').update(archive).digest('base64');
  const loader = await fs.readFile(source('scripts/rehearsal-boot.js'), 'utf8');
  await fs.writeFile(path.join(folder, 'runtime.bin'), archive);
  await fs.writeFile(path.join(folder, 'boot.js'), loader.replace('ARCHIVE_INTEGRITY', integrity)
    .replace('ARCHIVE_SIZE',(archive.length/1e6).toFixed(2)));
  const file = path.join(folder, 'index.html');
  const html = await fs.readFile(file, 'utf8');
  await fs.writeFile(file, html.replace('src="main.js"', 'src="boot.js"'));
}
