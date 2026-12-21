// SB.5c. The two hand-built tower games include a map change. An idle hero
// control can answer "can the line hold?", but cannot prove the player's run.
// node scripts/tower-review.mjs oasis /tmp/tower-check > /tmp/oasis.json
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { towerNights, towerGame } from './tower-nights.mjs';
import { digest, receipt, runtimeId } from './review-receipt.mjs';
import { experiencesFor } from '../src/act/plays.js';
import { reviewExperience } from '../src/act/experience.js';
import { HARDER } from '../src/act/world.js';

const expected = experiencesFor(['td']);
const devices = ['desktop', 'touch'];
const ended = r => r && !r.timedOut && Number.isFinite(r.guard) && r.held === (r.guard > 0)
  && r.put > 0 && r.gold?.spent?.build > 0 && Array.isArray(r.tree);
const balance = (camp, map, left) => map.start.gold + Math.floor(left * (camp.harder?.carry ?? HARDER.carry));

// These obligations concern the choices selected for these two examples.
// A creator choosing a short, single-map game does not have to meet them.
function seriesGap(camp, next, rows, investHero) {
  const at = camp.grow.next.at;
  if (rows?.length !== at + 1) return '未打到换图后的第一夜';
  for (const [i, r] of rows.entries()) {
    const map = i < at ? camp : next;
    if (!ended(r) || r.night !== i + 1 || r.map !== map.name || (i < at && !r.held)) return '缺连续布防、结算或换图';
    const prev = rows[i - 1];
    const g = r.gold;
    if (g.start !== balance(camp, map, prev?.gold.left ?? 0) || g.start + g.in - g.out !== g.left ||
        g.out !== g.spent.build + g.spent.upgrade + g.spent.hero) return '开局、收支或结余不符';
    if (prev && !prev.tree.every(id => r.tree.includes(id))) return '丢失已有强化';
  }
  if (!rows[at - 1].tree.length || !rows.some(r => r.gold.spent.upgrade > 0)
    || rows.some(r => r.gold.spent.hero > 0) !== investHero) return '缺局外成长、升塔或人物投入对照';
}

function controlsMatch(t, device, camp, next, fingerprint, bundle) {
  if (t?.device !== device || t.fingerprint !== fingerprint || !bundle || t.bundle !== bundle
    || !t.fresh || !t.seededThird || !t.seededVictory) return false;
  const { opening, built } = t.fresh;
  const { home, upgraded, fight, retry } = t.seededThird;
  const { later, reopened } = t.seededVictory;
  const cost = camp.line.builds.find(b => b.id === built?.line?.[0]?.kind)?.cost;
  return opening?.name === camp.name && opening.night === 1 && opening.gold === camp.start.gold && opening.line?.length === 0
    && built?.night === 1 && built.line?.length === 1 && built.gold === opening.gold - cost
    && home?.night === camp.grow.next.at && upgraded?.line?.[0]?.way && upgraded.damage > home.damage
    && fight?.view === 'body' && fight.gold > upgraded.gold && isDeepStrictEqual(home, retry)
    && later?.name === next.name && later.night === home.night + 1 && later.tree?.length > 0
    && later.gold === balance(camp, next, home.gold) && isDeepStrictEqual(later, reopened);
}

export function towerReport(game, evidence) {
  const { camp, dungeons } = game;
  const next = dungeons[camp.grow.next.to];
  const { towers: idle, nights, hero, controls } = evidence;
  const fingerprint = digest(game);
  const limits = [];
  const control = idle?.length === 1 && ended(idle[0]) && idle[0].map === camp.name && idle[0].night === 1;
  if (!control) limits.push('缺人物不出手的首夜布防');
  const gap = seriesGap(camp, next, nights, false);
  const other = seriesGap(camp, next, hero, true);
  if (gap) limits.push('先摆塔，' + gap);
  if (other) limits.push('先强人物，' + other);
  for (const key of devices) {
    if (!controlsMatch(controls?.[key], key, camp, next, fingerprint, controls?.desktop?.bundle))
      limits.push(key + ' 缺同版首夜操作、第三夜重试或换图读档');
  }

  // In the shared checks "towers" means no attacks by the hero. Both
  // spending plans in tower-nights, including its "towers" plan, attack.
  const review = reviewExperience(camp, { nights: gap ? [] : nights }, { expected });
  const defence = reviewExperience(camp, { towers: control ? idle : [] }, { expected });
  review.items = review.items.map(i => i.id === 'defence' ? defence.items.find(r => r.id === i.id) : i);
  const nextNight = review.items.find(i => i.id === 'nextNight');
  if (!gap && !other && nextNight?.status === 'observed') {
    const round = nights.at(-1);
    nextNight.fact += '第 ' + round.night + ' 夜换到' + camp.grow.next.name + '。先摆塔、先强人物两条路线分别有 '
      + round.gold.start + '、' + hero.at(-1).gold.start + ' 金开局，守点剩 ' + round.guard + '、' + hero.at(-1).guard + ' 血。';
  }
  return { title: camp.title, fingerprint, plays: camp.plays, nights: camp.grow.next.at + 1,
    expected, review, limits, evidence };
}

export function towerReceipt(game, { idle, towers, hero }, dir) {
  const id = game.camp.name;
  const controls = Object.fromEntries(devices.map(device => [device,
    JSON.parse(fs.readFileSync(path.join(dir, id + '-' + device + '.json'), 'utf8'))]));
  const report = towerReport(game, { towers: idle, nights: towers, hero, controls });
  return receipt(runtimeId(), report);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , id, dir] = process.argv;
  const game = towerGame(id);
  const runs = await towerNights(id, { nights: game.camp.grow.next.at + 1, idleControl: true });
  const report = towerReceipt(game, runs, dir);
  console.log(JSON.stringify({ results: [report] }, null, 2));
  if (report.limits.length) process.exitCode = 1;
}
