// Reproduce five revisions of one existing solo work, without an API key.
// node scripts/defence-drafts.mjs <built studio directory>
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseWork, workFile } from '../platform/src/works.js';
import { shortcutOf } from '../platform/src/shortcuts.js';
import { apply, checkBuild } from '../src/act/remake.js';
import { playOffers } from '../src/act/add-play.js';
import { partsOf } from '../src/act/parts.js';

export const draftSteps = [
  ['search', '换成动画赛璐璐'],
  ['watch', '加塔防'],
  ['post', '去掉防御设施'],
  ['pixel', '换成16位像素'],
  ['restore', '恢复防御设施'],
];

export async function defenceDrafts() {
  const file = new URL('../docs/data/acceptance/retry/field/companion.glf.json', import.meta.url);
  const original = parseWork(await fs.readFile(file, 'utf8'));
  if (original.why) throw new Error(original.why);
  const { base } = original;
  const name = '暮光营地';
  let game = apply(base, original.game, [{ op: 'rename', name }]).game;
  const revisions = [];
  for (const [id, text] of draftSteps) {
    const op = shortcutOf({ playOffers: playOffers([game.camp]), parts: partsOf(base, game) }, text);
    if (!op) throw new Error(text);
    const edit = apply(base, game, [op]);
    if (edit.why) throw new Error(edit.why);
    const bad = checkBuild(base, edit.game);
    if (bad.length) throw new Error(bad.join(' / '));
    const snapshot = workFile({ name, base }, edit.game, 'SU.55-' + id);
    if (snapshot.why) throw new Error(snapshot.why);
    game = parseWork(snapshot.body).game;
    revisions.push({ id, text, game, body: snapshot.body });
  }
  return revisions;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error('请指定工坊构建目录');
  const out = path.resolve(process.argv[2]);
  const target = path.join(out, 'act/levels');
  await fs.access(path.join(out, 'studio.js'));
  const drafts = await defenceDrafts();
  for (const { id, text, game, body } of drafts) {
    const stem = 'dusk-' + id;
    // Different preview URLs keep separate progress. The editable snapshots
    // retain the original project base and are safe to re-import.
    const level = structuredClone(game.camp);
    level.name = stem;
    if (level.waves) level.waves.flag = 'held:' + stem;
    await fs.writeFile(path.join(target, stem + '.json'), JSON.stringify(level));
    await fs.writeFile(path.join(out, stem + '.glf.json'), body);
    console.log(text, 'act/?level=' + stem);
  }
  // Explicit link to a private, editable copy. Only this build's snapshots
  // can be opened, and following the link again resumes the user's own work.
  const { build } = await import('esbuild');
  await build({
    entryPoints: [fileURLToPath(new URL('./open-draft.js', import.meta.url))],
    bundle: true, format: 'esm', outfile: path.join(out, 'open-draft.js'),
  });
  for (const { id } of drafts) {
    await fs.writeFile(path.join(out, 'edit-' + id + '.html'),
      `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>暮光营地 · 创作台</title><body style="color:#efffea;background:#132a32;margin:12vh 8vw;font:18px/1.7 system-ui">
<p id="draft" data-file="dusk-${id}.glf.json">正在打开你的《暮光营地》…</p>
<a href="act/?level=dusk-${id}" style="color:#a7efdf">直接试玩</a><script type="module" src="./open-draft.js"></script></body></html>`);
  }
}
