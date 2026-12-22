// Product qualification, separate from starting a playable draft. A plan row
// can finish technical work without signing off a game on the player's behalf.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assessReceipt, verifyReceipt } from './review-receipt.mjs';
import { checkFocus, factoryGaps } from './factory.mjs';
import { sceneReport, editionReport } from './scene-review.mjs';
import { PLAYS, allExperiences, experiencesFor } from '../src/act/plays.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const stages = {
  direction: ['设计取舍'],
  foundation: ['基础工程', '完整经历'],
  solo: ['基础工程', '完整经历', '手工样例'],
  fusion: ['基础工程', '完整经历', '融合对照'],
  generation: ['基础工程', '完整经历', '手工对照', '陌生愿望', '追改与重开'],
  gameplay: ['设计取舍', '基础工程', '完整经历', '手工样例', '陌生愿望', '追改与重开', '融合对照'],
  product: ['陌生愿望', '追改与重开', '融合对照', '版本比较'],
};
const text = (s) => typeof s === 'string' && !!s.trim();
const list = (a) => Array.isArray(a) ? a : [];
function localProof(source) {
  if (!text(source)) return false;
  const name = source.split('#')[0];
  if (!/^(docs|test|scripts)\//.test(name) || /\\|\.\.|:/.test(name)) return false;
  return fs.statSync(path.join(root, name), { throwIfNoEntry: false })?.isFile();
}

function loadReport(record) {
  if (!localProof(record.report) || !record.report.endsWith('.json')) return { error: '缺少实测记录' };
  try {
    const { results } = JSON.parse(fs.readFileSync(path.join(root, record.report), 'utf8'));
    return { results, ...verifyReceipt(results, record) };
  } catch { return { error: '实测记录无法核对' }; }
}

const required = (scope, record) => scope === 'generation' && (list(record.plays).length > 1 || list(record.checks).includes('together'))
  ? [...stages[scope], '融合对照'] : stages[scope];
const evidenceFor = (record, stage) => list(record.evidence).findLast((r) =>
  r?.work === record.work && r?.version === record.version && r?.stage === stage);

// A candidate is the actual work + revision under review. A change needs
// new observations. History stays, including a later refusal of the same build.
export function reviewGaps(scope, record, report) {
  return assessReview(scope, record, report).gaps;
}

function assessReview(scope, record = {}, report) {
  const gaps = [];
  let observations = [];
  const { work, version } = record;
  const current = (r) => r && r.work === work && r.version === version;
  if (!text(work) || !/^[a-f0-9]{7,64}$/i.test(version || '')) gaps.push('待指定作品和版本');
  if (!['direction', 'foundation'].includes(scope) || record.checks) {
    if (!list(record.checks).length) gaps.push('未选定关键经历');
    else {
      report ??= loadReport(record);
      if (report.error) gaps.push(report.error);
      else {
        const result = assessReceipt(report.results, record);
        gaps.push(...result.gaps);
        observations = result.observations;
      }
    }
  }
  for (const stage of required(scope, record)) {
    const row = evidenceFor(record, stage);
    if (row?.result !== 'passed' || !text(row.observed) || !localProof(row.source)) gaps.push(stage);
  }
  const last = list(record.feedback).at(-1);
  // A refusal with no revision applies to the named work. A refusal of a
  // specific older build is history, never a verdict on a replacement.
  if (last?.decision === 'rejected' && (!work || last.work === work)
    && (!version || !/^[a-f0-9]{7,64}$/i.test(last.version || '') || last.version === version)) gaps.push('本人未通过');
  else if (!current(last) || last.decision !== 'accepted' || last.by !== 'user' || !text(last.source) || !text(last.reason)) gaps.push('待本人确认这版');
  return { gaps, observations };
}

// A research baseline comes from design or earlier solo choices, never the
// subset returned by the new work. A compact wish may opt out explicitly.
export function selectionErrors(scope, record, solos = []) {
  const errors = [];
  const plays = list(record.plays);
  if (!plays.length || new Set(plays).size !== plays.length || plays.some((p) => !Object.hasOwn(PLAYS, p)))
    return ['缺少已声明的玩法范围'];
  if (scope === 'solo' && plays.length !== 1) errors.push('单玩必须单独核对');
  if (scope === 'fusion' && plays.length < 2)
    errors.push('组合漏掉单玩来源');
  const possible = experiencesFor(plays);
  const required = new Set();
  for (const p of plays) {
    const sources = solos.filter((r) => list(r.plays).includes(p));
    if (scope === 'fusion' && !sources.length) errors.push('缺少单玩来源 ' + p);
    if (sources.length) for (const row of sources) for (const k of list(row.checks)) required.add(k);
    else for (const k of experiencesFor([p])) required.add(k);
  }
  for (const e of allExperiences()) if (e.with && possible.includes(e.id)) required.add(e.id);
  const selected = list(record.checks);
  const omissions = list(record.omit);
  for (const o of omissions) {
    if (!required.has(o?.id) || selected.includes(o.id) || !text(o.reason) || !text(o.source)
      || !['user', 'wish'].includes(o.by)) errors.push('省略须有明确的创作者选择、来源和原因');
    else required.delete(o.id);
  }
  for (const k of required) if (!selected.includes(k)) errors.push('漏验已选经历 ' + k);
  for (const k of selected) if (!possible.includes(k)) errors.push('所选玩法不提供 ' + k);
  return errors;
}

// Proof for a manually composed route only covers that route. Later stages
// retain the existing solo, fusion, wish and editing reviews, in that order.
const delivery = [
  ['slice','手工段落'], ['whole','整作走查与大图实机'], ['rebuild','移走样作后重建'],
  ['fusion','单玩与拆合'], ['generation','陌生愿望、追改与重开'],
];
function checkDelivery(plan, items, blocked, errors) {
  const steps=plan.factory?.delivery;
  if (!steps) return;
  let previous;
  const evidence=new Set();
  for (const [step,name] of delivery) {
    const task=items.get(steps[step]);
    if (!task || task.status==='closed') {
      errors.push('作品验收缺少'+name);
      continue;
    }
    const fail=why=>{ blocked.add(task.id); errors.push(task.id+'：'+why); };
    if (previous) {
      if (!list(task.deps).includes(previous.id)) fail(name+'未依赖'+previous.id);
      if (task.status!=='todo' && (previous.status!=='done' || blocked.has(previous.id))) fail(name+'缺少前序实证');
    }
    if (['slice','whole','rebuild'].includes(step) && task.status==='done') {
      const proof=task.factory?.proof;
      const source=typeof proof==='string' ? proof.split('#')[0] : null;
      if (!localProof(proof) || evidence.has(source)) fail(name+'缺少独立证据');
      evidence.add(source);
    }
    if (['fusion','generation'].includes(step) && !list(plan.qualification?.[step]).includes(task.id))
      fail(name+'未接入原有验收');
    previous=task;
  }
}

export function qualification(plan) {
  const errors = []; const blocked = new Set(); const notices = []; const reviews = [];
  const order = plan.qualification;
  if (!order && !plan.route && !plan.factory) return { errors, blocked, notices, reviews };
  errors.push(...checkFocus(plan, localProof, blocked));
  if (plan.route && (!plan.routeEnd || list(order?.product).at(-1) !== plan.routeEnd
    || list(order?.product).length < 2)) errors.push('完整创作未接入工厂验收');
  const items = new Map(plan.items.map((it) => [it.id, it]));
  for (const key of ['scenes', 'craft', 'editions', 'drawings', 'pixels', 'suite', 'startup']) {
    if (!plan.factory?.[key]) continue;
    const rehearsal = items.get(plan.factory[key]);
    if (!rehearsal) { errors.push('连续操作未接入工作项'); continue; }
    if (!list(items.get(rehearsal.factory?.followUp)?.deps).includes(rehearsal.id)) {
      errors.push(rehearsal.id + '：后续生成与追改未依赖连续操作实测');
      blocked.add(rehearsal.id);
    }
    if (rehearsal.status !== 'done') continue;
    const file = rehearsal.factory?.proof;
    const report = key === 'editions' ? editionReport : sceneReport;
    const gaps = localProof(file) && file.endsWith('.json') ?
      report(path.join(root, file), rehearsal.factory?.revision || null, { craft: key === 'craft', drawings: key === 'drawings', pixels: key === 'pixels', suite: key === 'suite', startup: key === 'startup' }) : ['缺连续操作记录'];
    for (const gap of gaps) errors.push(rehearsal.id + '：' + gap);
    if (gaps.length) blocked.add(rehearsal.id);
  }
  const enrolled = new Set();
  const replayed = new Set();
  const solos = list(order?.solo).flatMap((id) => Object.values(items.get(id)?.acceptance || {}));
  const moments = new Map(allExperiences().map((e) => [e.id, e]));
  const fail = (id, reason) => { blocked.add(id); errors.push(id + '：' + reason); };
  let previous = [];
  for (const scope of Object.keys(stages)) {
    const ids = list(order?.[scope]);
    if (!ids.length) errors.push('验收路线缺少 ' + scope);
    // The two solo trials are peers. A later gameplay batch follows the
    // previous one, and must cover each gameplay separately.
    for (const id of ids) {
      const it = items.get(id);
      if (!it || enrolled.has(id) || it.status === 'closed') { fail(id, '验收项缺失、重复或已收起'); continue; }
      enrolled.add(id);
      if (!previous.length && scope !== 'direction') fail(id, '缺前一步验收');
      for (const dep of previous) if (!it.deps.includes(dep)) fail(id, '必须依赖验收 ' + dep);
      if (it.status !== 'todo' && previous.some((d) => blocked.has(d) || items.get(d)?.status !== 'done'))
        fail(id, '前一步验收未通过');
      const cases = it.acceptance || {};
      if (scope === 'product' && id === plan.routeEnd && !Object.hasOwn(cases, '整条创作流程')) fail(id, '缺少整条创作流程');
      if (!Object.keys(cases).length) fail(id, '缺少验收场景');
      if (scope === 'solo' || scope === 'gameplay') {
        for (const name of it.why?.gameplay || []) if (!Object.hasOwn(cases, name)) fail(id, name + ' 缺独立验收');
      }
      if (scope === 'generation') {
        if (!list(order.samples).length) fail(id, '缺少生成对照样本');
        for (const sample of list(order.samples)) {
          try {
            if (!/^[a-z][a-z0-9-]*$/.test(sample)) throw new Error();
            const file = path.join(root, 'docs/data/acceptance', sample + '.json');
            const { scenario, checks, sha256 } = JSON.parse(fs.readFileSync(file, 'utf8'));
            for (const hash of sha256) replayed.add(hash);
            if (!checks.length || checks.some((k) => !list(cases[scenario]?.checks).includes(k)))
              fail(id, scenario + ' 未覆盖原先要求的经历');
          } catch { fail(id, '无法核对生成样本 ' + sample); }
        }
      }
      const versions = new Set();
      const designs = new Set();
      for (const [name, record] of Object.entries(cases)) {
        if (!text(name) || !record || typeof record !== 'object') { fail(id, '验收场景无效'); continue; }
        const checks = list(record.checks);
        if (!['direction', 'foundation'].includes(scope) && it.status === 'doing' && !checks.length)
          fail(id, name + ' 开工前须选定关键经历');
        if (checks.some((x) => !moments.has(x)) || new Set(checks).size !== checks.length) fail(id, name + ' 有未声明或重复的经历');
        if (['solo', 'fusion', 'generation'].includes(scope) || (['gameplay', 'product'].includes(scope) && it.status !== 'todo')) {
          const sources = scope === 'solo' ? [] : solos;
          for (const problem of selectionErrors(scope, record, sources)) fail(id, name + ' ' + problem);
        }
        const report = record.report && loadReport(record);
        if (report?.error) fail(id, name + ' ' + report.error);
        if (record.version && versions.has(record.version)) fail(id, name + ' 不能重复使用另一个场景的版本');
        versions.add(record.version);
        const { gaps, observations } = assessReview(scope, record, report);
        if (scope === 'generation' && report?.row?.design) {
          if (designs.has(report.row.design)) gaps.push('不同意图使用了相同设计');
          designs.add(report.row.design);
        }
        if (['generation', 'gameplay', 'product'].includes(scope)) {
          for (const key of checks) {
            const entry = moments.get(key);
            if (entry && (!entry.first.length || !entry.edit.length)) gaps.push(entry.name + '缺少首版或追改入口');
          }
          gaps.push(...factoryGaps(report?.row, record, id === plan.routeEnd ? 5 : 2, loadReport, replayed));
        }
        reviews.push({ id, name, scope, record, row: report?.row, gaps, observations });
        if (it.status === 'done' && gaps.length) fail(id, name + ' 尚缺 ' + gaps.join('、'));
        const last = list(record?.feedback).at(-1);
        if (last?.decision === 'rejected') {
          const label = gaps.includes('本人未通过') ? '' : '旧版反馈 · ';
          notices.push(id + ' ' + name + ' · ' + label + last.work + ' 本人未通过。' + last.reason);
        }
      }
      if (scope === 'gameplay' || scope === 'product') previous = [id];
    }
    if (!['gameplay', 'product'].includes(scope)) previous = ids;
  }
  for (const it of plan.items) {
    if (it.acceptance && !enrolled.has(it.id)) fail(it.id, '验收场景未接入路线');
    if (it.reviewFor && !items.get(it.reviewFor)?.deps.includes(it.id)) fail(it.id, '后续验收未依赖这项工作');
  }
  for (const id of plan.route?.find((r) => r.step === 2)?.items || []) {
    const it = items.get(id);
    if (it && it.status !== 'closed' && !(it.status === 'done' && list(order?.legacy).includes(id))
      && !enrolled.has(id) && !enrolled.has(it.reviewFor)) fail(id, '新玩法未指定实际验收项');
  }
  checkDelivery(plan, items, blocked, errors);
  return { errors, blocked, notices, reviews };
}

// Keep uncovered evidence visible while a qualification is still open.
export function reviewSummary(plan) {
  const labels = { passed: '有记录', partial: '部分', failed: '未过' };
  const result = qualification(plan);
  const rows = result.reviews.map(({ id, name, scope, record, gaps, observations }) => {
    const rows = required(scope, record).map((k) => k + ' ' + (labels[evidenceFor(record, k)?.result] || '待验'));
    rows.push('本人' + (gaps.includes('本人未通过') ? '未通过' : gaps.includes('待本人确认这版') ? '待确认' : '已确认'));
    const missing = gaps.filter((g) => g !== '待本人确认这版' && g !== '本人未通过');
    const notes = observations.map((o) => '\n  试玩参考（不影响工程验收）' + o.name + ' · ' + o.fact);
    return id + ' ' + name + ' · ' + rows.join(' / ') + (missing.length ? '\n  尚缺 ' + missing.join('、') : '') + notes.join('');
  });
  const scenes = plan.items.find(it => it.id === plan.factory?.scenes);
  if (scenes) rows.push(scenes.id + ' 三段连续操作 · ' +
    (scenes.status === 'done' && !result.blocked.has(scenes.id) ? '工程有记录' : '待验') + ' / 观感另记，独立于单玩与融合');
  const craft = plan.items.find(it => it.id === plan.factory?.craft);
  if (craft) rows.push(craft.id + ' 剑刃轨迹、图鉴与培养 · ' +
    (craft.status === 'done' && !result.blocked.has(craft.id) ? '桌面与模拟触屏有记录' : '待验') + ' / 手感与观感待本人确认');
  const editions = plan.items.find(it => it.id === plan.factory?.editions);
  if (editions) rows.push(editions.id + ' 同画风三套主题 · ' +
    (editions.status === 'done' && !result.blocked.has(editions.id) ? '装配和开销有记录' : '待验') + ' / 用户否决作为不同画风的依据');
  const drawings = plan.items.find(it => it.id === plan.factory?.drawings);
  if (drawings) rows.push(drawings.id + ' 同主题画风对照 · ' +
    (drawings.status === 'done' && !result.blocked.has(drawings.id) ? '同题材实玩和两档开销有记录' : '待验') + ' / 旧版像素操作被否决，保留作对照');
  const pixels = plan.items.find(it => it.id === plan.factory?.pixels);
  if (pixels) rows.push(pixels.id + ' 两种像素画法 · ' +
    (pixels.status === 'done' && !result.blocked.has(pixels.id) ? '同输入镜头和各三段操作有记录' : '待验') + ' / 本人手感、配套与真机另验');
  const suite = plan.items.find(it => it.id === plan.factory?.suite);
  if (suite) rows.push(suite.id + ' 四种画风配套 · ' +
    (suite.status === 'done' && !result.blocked.has(suite.id) ? '装备、角色、图鉴和事件反馈有记录' : '待验') + ' / 真机与本人观感另验');
  const startup = plan.items.find(it => it.id === plan.factory?.startup);
  if (startup) rows.push(startup.id + ' 白模基准与冷启动 · ' +
    (startup.status === 'done' && !result.blocked.has(startup.id) ? '同输入机位、首次移动和换装有记录' : '待验') + ' / 真机速度另验');
  if (plan.factory?.delivery) {
    const stepStatus=delivery.map(([step,name])=>{
      const id=plan.factory.delivery[step], task=plan.items.find(i=>i.id===id);
      return id+' '+name+' '+(task?.status==='done' && !result.blocked.has(id)?'有记录':'待验');
    });
    rows.push('作品实走与复用 · '+stepStatus.join(' → '));
  }
  return rows.join('\n');
}
