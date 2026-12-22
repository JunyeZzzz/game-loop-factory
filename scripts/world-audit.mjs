// Off the first-play path. Take the brief and comparison work separately
// so that the snapshot being audited cannot choose its own requirements.
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { parseWork } from '../platform/src/works.js';
import { designWorld } from '../src/act/world-design.js';
import { LAND } from '../src/act/world-options.js';
import { auditGraph } from '../src/act/graph-review.js';
import { reviewWorld } from '../src/act/world-review.js';

function read(file) {
  const copy = parseWork(fs.readFileSync(file,'utf8'));
  if (copy.why) throw new Error(copy.why);
  return copy.game.camp;
}
function matrix() {
  let checked = 0;
  const failures = [];
  for (const landform of Object.keys(LAND)) for (const seed of [1,999999,87162]) {
    for (const pace of ['short','long']) for (const habitats of [0,2,4,5]) for (const approaches of [0,1,2,3]) {
      if (!habitats && !approaches) continue;
      const plays = [...(habitats?['pets']:[]),...(approaches?['td']:[])];
      const world = {landform,seed,pace,...(habitats?{habitats}:{}),...(approaches?{approaches}:{})};
      const input = {title:'交叉检查',plays,world};
      checked++;
      try {
        const { issues } = reviewWorld(designWorld(input).camp,input);
        if (issues.length) failures.push({world,issues});
      } catch (e) { failures.push({world,issues:[e.message]}); }
    }
  }
  return {checked,failures};
}

const {values,positionals} = parseArgs({allowPositionals:true, options:{
  matrix:{type:'boolean'}, source:{type:'string'}, mode:{type:'string',default:'new'},
  'new-links':{type:'boolean'}, reason:{type:'string'}, keep:{type:'string',multiple:true},
}});
if (values.matrix) {
  const report = matrix();
  console.log(JSON.stringify(report,null,2));
  if (report.failures.length) process.exitCode = 1;
} else {
  const [wish,work] = positionals;
  if (!wish || !work || !values.source) throw new Error('用法 node scripts/world-audit.mjs 愿望.json 作品.glf.json --source 对照.glf.json，或单独运行 --matrix');
  if (!['new','replan','reuse','append','edit','style'].includes(values.mode)) throw new Error('未知的创作方式');
  const {input,expect} = JSON.parse(fs.readFileSync(wish,'utf8'));
  const options = {expect, source:read(values.source), requireNewLinks:values['new-links'], mode:values.mode, reason:values.reason, locks:values.keep};
  const audit=input.graph?auditGraph:reviewWorld;
  const report = audit(read(work),input,options);
  console.log(JSON.stringify(report,null,2));
  if (report.issues.length) process.exitCode = 1;
}
