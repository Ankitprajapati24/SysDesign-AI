// One outline of the design document, used by every download format
// (Word, PDF, HTML), so they always contain the same thing.
//
// A section is { heading, level (1-3), blocks }. Blocks:
//   { type: 'p', text, label? }      paragraph (optional bold label)
//   { type: 'list', items }           bullet list
//   { type: 'table', head, rows }     table (strings)
//   { type: 'diagram', title, code }  Mermaid diagram (rendered by each exporter)
//   { type: 'code', text }            preformatted text (SQL)

export const STANDARDS = {
  ieee29148: { label: 'ISO/IEC/IEEE 29148:2018', short: 'IEEE 29148' },
  ieee830: { label: 'IEEE Std 830-1998', short: 'IEEE 830' },
  agile: { label: 'Agile (user stories)', short: 'Agile' },
};

export const DIAGRAMS = [
  { key: 'architecture_mermaid', title: 'System Architecture (High-Level Design)' },
  { key: 'erd_mermaid', title: 'Entity Relationship Diagram (ERD)' },
  { key: 'class_diagram_mermaid', title: 'Class Diagram' },
  { key: 'use_case_diagram_mermaid', title: 'Use Case Diagram' },
  { key: 'sequence_diagram_mermaid', title: 'Sequence Diagram' },
  { key: 'activity_diagram_mermaid', title: 'Activity Diagram' },
  { key: 'flowchart_mermaid', title: 'System Flowchart' },
  { key: 'dfd_level0_mermaid', title: 'Data Flow Diagram — Level 0 (Context Diagram)' },
  { key: 'dfd_mermaid', title: 'Data Flow Diagram — Level 1' },
  { key: 'dfd_level2_mermaid', title: 'Data Flow Diagram — Level 2 (Process 1.0)' },
];

const s = (v) => (v == null ? '' : String(v));
const sec = (heading, level, blocks) => ({ heading, level, blocks: blocks.filter(Boolean) });
const list = (items) => (items && items.length ? { type: 'list', items: items.map(s) } : null);
const p = (text, label) => (text ? { type: 'p', text: s(text), label } : null);
const table = (head, rows) => (rows && rows.length ? { type: 'table', head, rows } : null);

function frTable(srs) {
  return table(['ID', 'Requirement', 'Priority', 'Description'],
    (srs.functional_requirements || []).map((r) => [s(r.id), s(r.title), s(r.priority), s(r.description)]));
}

function nfrTable(srs) {
  return table(['ID', 'Category', 'Requirement'],
    (srs.non_functional_requirements || []).map((r) => [s(r.id), s(r.type), s(r.description)]));
}

function acceptance(srs) {
  return table(['Requirement', 'Acceptance criteria'],
    (srs.functional_requirements || []).filter((r) => (r.acceptance_criteria || []).length)
      .map((r) => [`${s(r.id)} ${s(r.title)}`, r.acceptance_criteria.map(s).join('\n')]));
}

function traceability(srs) {
  return table(['Use case', 'Requirements', 'Actors'],
    (srs.traceability || []).map((t) => [s(t.use_case), (t.requirements || []).join(', '), (t.actors || []).join(', ')]));
}

function architectureBlocks(srs) {
  const a = srs.architecture;
  if (!a || typeof a !== 'object') return [];
  return [
    table(['Component', 'Kind', 'Technology', 'Responsibility', 'Scaling'],
      (a.components || []).map((c) => [s(c.name), s(c.kind), s(c.technology), s(c.responsibility), s(c.scaling)])),
    table(['Capacity estimate', 'Value', 'Reasoning'],
      (a.capacity || []).map((c) => [s(c.metric), s(c.value), s(c.reasoning)])),
    table(['Bottleneck', 'Design decision'],
      (a.scaling_decisions || []).map((d) => [s(d.concern), s(d.strategy)])),
  ];
}

// IEEE Std 830-1998, the classic SRS layout (common in coursework).
function ieee830(srs) {
  const frs = srs.functional_requirements || [];
  return [
    sec('1. Introduction', 1, []),
    sec('1.1 Purpose', 2, [p(srs.purpose)]),
    sec('1.2 Scope', 2, [p(srs.scope)]),
    sec('1.3 Definitions, Acronyms and Abbreviations', 2, [p('SRS: Software Requirements Specification. FR: functional requirement. NFR: non-functional requirement.')]),
    sec('1.4 Overview', 2, [p('Section 2 describes the product in general; Section 3 lists the specific requirements.')]),
    sec('2. Overall Description', 1, []),
    sec('2.1 Product Perspective', 2, [p(srs.architecture ? 'A new, self-contained system. Its high-level architecture is described in Appendix A.' : 'A new, self-contained system.')]),
    sec('2.2 Product Functions', 2, [list(frs.map((r) => `${s(r.id)}: ${s(r.title)}`))]),
    sec('2.3 User Characteristics', 2, [list(srs.user_classes)]),
    sec('2.4 Constraints', 2, [list(srs.constraints) || p('None identified.')]),
    sec('2.5 Assumptions and Dependencies', 2, [list(srs.assumptions) || p('None identified.')]),
    sec('3. Specific Requirements', 1, []),
    sec('3.1 Functional Requirements', 2, [frTable(srs), acceptance(srs)]),
    sec('3.2 Non-Functional Requirements', 2, [nfrTable(srs)]),
    ...(srs.architecture ? [sec('Appendix A. System Architecture and Scale', 1, architectureBlocks(srs))] : []),
    ...((srs.traceability || []).length ? [sec('Appendix B. Traceability Matrix', 1, [traceability(srs)])] : []),
  ];
}

// ISO/IEC/IEEE 29148:2018, the current international SRS standard (replaces IEEE 830).
function ieee29148(srs) {
  return [
    sec('1. Introduction', 1, []),
    sec('1.1 Purpose', 2, [p(srs.purpose)]),
    sec('1.2 Scope', 2, [p(srs.scope)]),
    sec('1.3 Product Overview', 2, [p('Users and stakeholders:'), list(srs.user_classes)]),
    sec('2. Requirements', 1, []),
    sec('2.1 Functions', 2, [frTable(srs)]),
    sec('2.2 Performance and Quality Requirements', 2, [nfrTable(srs)]),
    sec('2.3 Design Constraints', 2, [list(srs.constraints) || p('None identified.')]),
    sec('2.4 Assumptions and Dependencies', 2, [list(srs.assumptions) || p('None identified.')]),
    ...(srs.architecture ? [sec('2.5 System Architecture and Scale', 2, architectureBlocks(srs))] : []),
    sec('3. Verification', 1, [p('Each functional requirement is verified by its acceptance criteria.'), acceptance(srs)]),
    ...((srs.traceability || []).length ? [sec('4. Traceability', 1, [traceability(srs)])] : []),
  ];
}

// Agile: product vision, personas and user stories with acceptance criteria.
function agile(srs) {
  const stories = (srs.functional_requirements || []).map((r) => [
    s(r.id),
    s(r.user_story || `${s(r.title)}: ${s(r.description)}`),
    s(r.priority),
    (r.acceptance_criteria || []).map(s).join('\n'),
  ]);
  return [
    sec('1. Product Vision', 1, [p(srs.purpose), p(srs.scope, 'Scope')]),
    sec('2. Personas', 1, [list(srs.user_classes)]),
    sec('3. User Stories', 1, [table(['ID', 'User story', 'Priority', 'Acceptance criteria'], stories)]),
    sec('4. Quality Attributes (Non-Functional Requirements)', 1, [nfrTable(srs)]),
    sec('5. Constraints and Assumptions', 1, [list([...(srs.constraints || []), ...(srs.assumptions || [])]) || p('None identified.')]),
    ...(srs.architecture ? [sec('6. Architecture and Scale', 1, architectureBlocks(srs))] : []),
  ];
}

export function srsSections(srs) {
  if (!srs) return [];
  const std = srs.standard || 'ieee29148';
  const build = { ieee830, agile }[std] || ieee29148;
  return build(srs);
}

/**
 * @param {object} artifacts  the project's artifacts
 * @param {string} projectTitle
 * @param {'all'|'srs'} scope
 */
export function buildOutline(artifacts, projectTitle, scope = 'all') {
  const srs = artifacts?.srs;
  const title = srs?.project_title || projectTitle || 'Untitled Project';
  const standard = STANDARDS[srs?.standard || 'ieee29148'];
  const parts = [];

  if (srs) {
    parts.push(sec('Software Requirements Specification', 1, [p(`Prepared following ${standard.label}.`)]));
    srsSections(srs).forEach((x) => parts.push({ ...x, level: Math.min(x.level + 1, 3) }));
  }

  if (scope === 'all') {
    const diagrams = DIAGRAMS.filter((d) => artifacts?.[d.key]);
    if (diagrams.length) {
      parts.push(sec('Design Diagrams', 1, []));
      diagrams.forEach((d) => parts.push(sec(d.title, 2, [{ type: 'diagram', title: d.title, code: artifacts[d.key] }])));
    }
    if (artifacts?.sql_schema) {
      parts.push(sec('Database Schema (SQL)', 1, [{ type: 'code', text: artifacts.sql_schema }]));
    }
  }

  return {
    title,
    subtitle: scope === 'srs' ? 'Software Requirements Specification' : 'Software Design Document',
    standard: srs ? standard.label : null,
    date: new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' }),
    sections: parts,
  };
}

export function fileBase(title) {
  return (title || 'arcflow-design').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'arcflow-design';
}
