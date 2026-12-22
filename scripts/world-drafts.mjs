// Rebuild a playable and an editable copy from each independent brief.
// node scripts/world-drafts.mjs <built studio directory> <wish.json> ...
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import R from '@dimforge/rapier3d-compat';
import { build } from 'esbuild';
import { isDeepStrictEqual } from 'node:util';
import { apply, checkBuild } from '../src/act/remake.js';
import { makeFirst } from '../src/act/first.js';
import { parseWork, workFile } from '../platform/src/works.js';

export async function fromWish({ wish, input, revision }) {
  const start=Date.now();
  const result = await makeFirst(R, { text:wish, plan:revision?.source??input });
  if (result.why) throw new Error(result.why);
  // A corrected draft is replayed through the normal editor, never rebuilt
  // from the desired result. Keep the original and its changes auditable.
  if(revision) {
    if(!revision.source||!Array.isArray(revision.changes)||!revision.changes.length)
      throw new Error('追改需要原始蓝图和具体改动');
    const edited=apply(result.game.camp.name,result.game,revision.changes);
    if(edited.why) throw new Error(edited.why);
    const issues=checkBuild(edited.game.camp.name,edited.game);
    if(issues.length) throw new Error(issues.join('，'));
    if(!isDeepStrictEqual(edited.game.camp.worldPlan?.request,input)) throw new Error('追改结果与登记的蓝图不符');
    result.game=edited.game;
    result.report={origin:'edited-graph',world:input,calls:result.calls,ms:Date.now()-start};
  }
  const snapshot = workFile({name:input.title,base:'original'},result.game,input.tactics?'SU.58':input.graph?'SU.57':'SU.56');
  if (snapshot.why) throw new Error(snapshot.why);
  const copy = parseWork(snapshot.body);
  if (copy.why) throw new Error(copy.why);
  return {game:copy.game, body:snapshot.body, report:result.report};
}

async function publish(dir, files) {
  await R.init();
  await fs.access(path.join(dir, 'studio.js'));
  const seen = new Set();
  for (const file of files) {
    const id = path.basename(file,'.json');
    if (!/^[a-z][a-z0-9-]+$/.test(id) || seen.has(id)) throw new Error('请使用不同的英文文件名');
    seen.add(id);
    const brief = JSON.parse(await fs.readFile(file, 'utf8'));
    const {game,body,report} = await fromWish(brief);
    const level = structuredClone(game.camp);
    level.name = id;
    if (level.waves) level.waves.flag = 'held:'+id;
    await fs.writeFile(path.join(dir,'act/levels',id+'.json'),JSON.stringify(level));
    await fs.writeFile(path.join(dir,id+'.glf.json'),body);
    await fs.writeFile(path.join(dir,'edit-'+id+'.html'),
      `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>打开作品 · 创作台</title><body style="color:#efffea;background:#132a32;margin:12vh 8vw;font:18px/1.7 system-ui">
<p id="draft" data-file="${id}.glf.json">正在打开你的独立作品…</p>
<a href="act/?level=${id}" style="color:#a7efdf">直接试玩</a><script type="module" src="./open-draft.js"></script></body></html>`);
    console.log(level.title,report.ms+'ms',report.calls+' calls','act/?level='+id);
  }
  await build({entryPoints:[fileURLToPath(new URL('./open-draft.js',import.meta.url))],
    bundle:true, minify:true, format:'esm', outfile:path.join(dir,'open-draft.js')});
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , dir, ...files] = process.argv;
  if (!dir || !files.length) throw new Error('指定工坊构建目录和愿望 JSON 文件');
  await publish(path.resolve(dir),files);
}
