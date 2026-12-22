import { readFileSync } from 'node:fs';
import { COVERS, ELEMENTS, HEADINGS } from '../src/act/graph-brief.js';

// Keep the optional local decoder's vocabulary in sync with the editor.
export function graphGrammar() {
  const vocab=Object.entries({cover:COVERS,heading:HEADINGS,element:ELEMENTS});
  const template=readFileSync(new URL('./world-plan.gbnf',import.meta.url),'utf8');
  const rules=vocab.map(([id,values])=>id+' ::= '+values.map(v=>JSON.stringify(JSON.stringify(v))).join(' | '));
  return template+rules.join('\n')+'\n';
}
