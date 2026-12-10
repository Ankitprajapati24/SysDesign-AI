// "What changed" after an AI edit: compares the design before and after, so each
// reply can show a small changelog (+ added, - removed, ~ documents updated).

const DOC_KEYS = [
  ['srs', 'SRS', ['srs']],
  ['architecture', 'Architecture', ['architecture_mermaid']],
  ['erd', 'ERD', ['erd_mermaid']],
  ['class', 'Class', ['class_diagram_mermaid']],
  ['usecase', 'Use case', ['use_case_diagram_mermaid']],
  ['sequence', 'Sequence', ['sequence_diagram_mermaid']],
  ['activity', 'Activity', ['activity_diagram_mermaid']],
  ['flowchart', 'Flowchart', ['flowchart_mermaid']],
  ['dfd', 'DFD', ['dfd_mermaid', 'dfd_level0_mermaid', 'dfd_level1_mermaid', 'dfd_level2_mermaid']],
  ['sql', 'SQL', ['sql_schema']],
];

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function model(artifacts) {
  const m = artifacts?.design_model;
  if (!m) return null;
  if (typeof m === 'string') {
    try { return JSON.parse(m); } catch { return null; }
  }
  return m;
}

const nameOf = (x) => (typeof x === 'string' ? x : x?.name);
// name -> how it is written, matched without regard to case ("order" = "Order")
const names = (list) => new Map((list || []).map(nameOf).filter(Boolean).map((n) => [n.toLowerCase(), n]));

// Returns { added, removed, docs: [{ tab, label }], more } (empty lists when nothing changed).
// `max` caps how many added/removed names are listed; `more` counts the rest.
export function designDiff(before, after, { max = 6 } = {}) {
  const docs = before && after
    ? DOC_KEYS.filter(([, , keys]) => keys.some((k) => !same(before[k], after[k]))).map(([tab, label]) => ({ tab, label }))
    : [];
  const a = model(before), b = model(after);
  const added = [], removed = [];
  if (a && b) {
    // Entities (tables/classes) and components (services) are what people name in a change
    for (const key of ['entities', 'components']) {
      const was = names(a[key]), now = names(b[key]);
      now.forEach((n, k) => { if (!was.has(k)) added.push(n); });
      was.forEach((n, k) => { if (!now.has(k)) removed.push(n); });
    }
  }
  const more = Math.max(0, added.length - max) + Math.max(0, removed.length - max);
  return { added: added.slice(0, max), removed: removed.slice(0, max), docs, more };
}

export const hasChanges = (d) => !!d && (d.added.length > 0 || d.removed.length > 0 || d.docs.length > 0);
