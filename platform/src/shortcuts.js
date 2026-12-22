// Exact, reversible edits only. A longer wish must reach the normal editor
// intact, including any constraints after the first clause.
export function shortcutOf(project, text) {
  const add = project.playOffers?.find(o => o.label === text || o.aliases?.includes(text));
  if (add) return { op: 'addPlay', id: add.id };
  for (const part of project.parts || []) {
    if (part.phrases?.includes(text)) return { op: 'part', id: part.id, v: part.state === 'off' };
    if (part.id === 'artStyle') {
      const style = part.options.find(o => o.ready && ('换成' + o.name).replaceAll(' ', '') === text.replaceAll(' ', ''));
      if (style) return { op: 'part', id: part.id, v: style.id };
    }
  }
  return null;
}
