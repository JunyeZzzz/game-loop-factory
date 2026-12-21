// This id pins observations to a work, its exact data and the implementation
// tested. It is a revision identifier, not a signature or a player verdict.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { PLAYS, experiencesFor, allExperiences } from '../src/act/plays.js';

export const digest = (value) => createHash('sha256').update(JSON.stringify(value, (_, v) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v)).digest('hex');

// Include local, uncommitted changes. Avoid line-ending churn on Windows.
export function runtimeId() {
  const hash = createHash('sha256');
  for (const file of ['scripts/experience-audit.mjs', 'package-lock.json']) {
    hash.update(file).update(fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8').replaceAll('\r\n', '\n'));
  }
  for (const name of ['src/act', 'platform/src']) {
    const dir = new URL('../' + name + '/', import.meta.url);
    const files = fs.readdirSync(dir, { recursive: true }).map((f) => f.replaceAll('\\', '/')).sort();
    for (const file of files.filter((f) => /\.(jsx?|json|css|html)$/.test(f))) {
      hash.update(name + '/' + file).update(fs.readFileSync(new URL(file, dir), 'utf8').replaceAll('\r\n', '\n'));
    }
  }
  return hash.digest('hex');
}

export function receipt(runtime, result) {
  const data = { runtime, ...result };
  return { ...data, revision: digest(data) };
}

// Required moments come from the plan, never the returned subset of checks.
export function verifyReceipt(results, record) {
  const row = results?.find((r) => r.title === record.work && r.revision === record.version);
  if (!row) return { error: '缺少对应作品的实测版本' };
  const { revision, ...data } = row;
  if (![row.runtime, row.fingerprint].every((s) => /^[a-f0-9]{64}$/.test(s))
    || revision !== digest(data) || !Array.isArray(row.review?.items) || !Array.isArray(row.expected)) return { error: '实测内容与版本不符' };
  return { row };
}

// Old reports use "risk" both for skipped steps and for outcomes such as
// winning with full health. Only the latter can be notes, and only when the
// recorded action actually happened. Never classify by the wording of a fact.
const completedNight = (r) => Number.isInteger(r?.night) && typeof r.held === 'boolean' && !r.timedOut;
const valueEvidence = {
  defence({ towers: t }) {
    return completedNight(t?.[0]) && t[0].put > 0 && t[0].held && t[0].guard > 0;
  },
  nextNight({ towers, nights }) {
    const rows = towers || nights;
    return completedNight(rows?.[0]) && rows[0].held && completedNight(rows[1]) && rows[1].night === rows[0].night + 1;
  },
  together({ towers, baseline }) {
    return completedNight(towers?.[0]) && completedNight(baseline?.[0])
      && towers[0].put > 0 && baseline[0].pet?.id && baseline[0].pet.post;
  },
  capture({ retry, journey }) {
    const rows = (retry || journey)?.timeline;
    return Array.isArray(rows) && rows.some((r) => r?.missed > 0 && Number.isFinite(r.wokeAt)
      && r.retry?.hits > 0 && Number.isFinite(r.retry.seconds));
  },
  training({ retry, journey }) {
    const { available, before, after } = (retry || journey)?.management?.training || {};
    return available && after?.lv > before?.lv && ['hpMax', 'dmg', 'every'].some((k) =>
      Number.isFinite(before[k]) && Number.isFinite(after[k]) && after[k] !== before[k]);
  },
};

// Recompute the obligations from the preselected checks. A green combined
// trace cannot stand in for either of the two runs with one side removed.
export function inspectReceipt(results, record) {
  return assessReceipt(results, record).gaps;
}

export function assessReceipt(results, record) {
  const { row, error } = verifyReceipt(results, record);
  const gaps = [], observations = [];
  if (error) return { gaps: [error], observations };
  const last = record.feedback?.at(-1);
  const answers = last?.by === 'user' && last.work === record.work && last.version === record.version ? last.addressed : {};
  const labels = new Map(allExperiences().map((e) => [e.id, e.name]));
  function check(run, ids, prefix = '', key = '') {
    if (run.limits?.length) gaps.push(prefix + '试跑有未覆盖项');
    for (const id of ids) {
      const item = run.review?.items?.find?.((e) => e?.id === id);
      const answer = answers?.[key + id];
      if (!item || !Array.isArray(run.expected) || !run.expected.includes(id) || !item.expected || !item.fact || !item.ask
        || !['observed', 'risk'].includes(item.status)) gaps.push(prefix + (item?.name || labels.get(id) || id) + '缺失或未验证');
      else if (item.status === 'risk') {
        if (Object.hasOwn(valueEvidence, id)) {
          if (valueEvidence[id](run.evidence || {}))
            observations.push({ key: key + id, name: prefix + item.name, fact: item.fact });
          else gaps.push(prefix + item.name + '缺失或未验证');
        } else if (!(typeof answer === 'string' && answer.trim())) gaps.push(prefix + item.name + '风险待回应');
      }
    }
  }
  check(row, record.checks);
  const plays = Array.isArray(record.plays) ? record.plays : [];
  const sameSet = (a, b) => Array.isArray(a) && a.length === b.length && b.every((p) => a.includes(p));
  if (plays.length && !sameSet(row.plays, plays)) gaps.push('实测缺少对应的玩法范围');
  if (plays.length < 2) return { gaps, observations };
  const variants = Array.isArray(row.without) ? row.without : [];
  const seen = new Set([row.fingerprint]);
  for (const drop of plays) {
    const kept = plays.filter((p) => p !== drop);
    const prefix = '移除' + (PLAYS[drop]?.name || drop) + '后';
    const matches = variants.filter((c) => c?.drop === drop);
    const v = matches[0];
    if (matches.length !== 1 || !sameSet(v.plays, kept) || v.from !== row.fingerprint || v.nights !== row.nights
      || !/^[a-f0-9]{64}$/.test(v.fingerprint) || seen.has(v.fingerprint)) {
      gaps.push(prefix + '缺同版对照'); continue;
    }
    seen.add(v.fingerprint);
    check(v, experiencesFor(kept, record.checks), prefix, 'without.' + drop + '.');
  }
  return { gaps, observations };
}
