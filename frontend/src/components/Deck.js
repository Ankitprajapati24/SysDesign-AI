import { useEffect, useRef, useState } from 'react';
import Logo from './Logo';
import ThemeToggle from './ThemeToggle';
import { DEVELOPER, PRICING } from '../data/developer';
import { SOCIALS } from './SocialLinks';
import './Deck.css';

// ArchFlow pitch deck (/deck): a vertical "engineering blueprint" story.
// One idea per sheet; the headline states the point, the visual proves it.

const SHEETS = [
  { id: 'intro', label: 'ArchFlow' },
  { id: 'problem', label: 'The problem' },
  { id: 'how', label: 'How it works' },
  { id: 'outputs', label: 'What you get' },
  { id: 'dfd', label: 'Levelled DFDs' },
  { id: 'compare', label: 'Comparison' },
  { id: 'standards', label: 'Standards' },
  { id: 'roadmap', label: 'Roadmap' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'developer', label: 'Developer' },
];

const isLocal = typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname);

function TitleBlock({ index, title }) {
  return (
    <div className="dk-titleblock" aria-hidden="true">
      <span>ArchFlow</span>
      <span>SHEET {String(index + 1).padStart(2, '0')}/{SHEETS.length}</span>
      <span>{title}</span>
    </div>
  );
}

function Sheet({ index, eyebrow, title, lead, children, wide }) {
  const s = SHEETS[index];
  return (
    <section id={s.id} className={`dk-sheet ${wide ? 'wide' : ''}`} aria-labelledby={`${s.id}-title`}>
      <div className="dk-sheet-inner">
        {eyebrow && <div className="dk-eyebrow">{eyebrow}</div>}
        <h2 id={`${s.id}-title`} className="dk-title">{title}</h2>
        {lead && <p className="dk-lead">{lead}</p>}
        <div className="dk-visual">{children}</div>
      </div>
      <TitleBlock index={index} title={s.label} />
    </section>
  );
}

/* ── Visuals ─────────────────────────────────────────────────────────── */

const OUTPUTS = ['SRS', 'ERD', 'SQL', 'UML', 'DFD 0·1·2', 'Architecture'];

function Pipeline() {
  return (
    <svg className="dk-svg" viewBox="0 0 760 300" role="img" aria-label="Your idea becomes one design model, which produces the SRS, ERD, SQL, UML, DFDs and architecture">
      <g className="dk-node">
        <rect x="20" y="115" width="170" height="70" rx="14" />
        <text x="105" y="145" className="dk-t-strong">Your idea</text>
        <text x="105" y="166" className="dk-t-small">"A library app where…"</text>
      </g>
      <path className="dk-flow" d="M190 150 H300" />
      <g className="dk-node core">
        <polygon points="370,85 430,118 430,182 370,215 310,182 310,118" />
        <text x="370" y="146" className="dk-t-strong">Design</text>
        <text x="370" y="166" className="dk-t-strong">model</text>
      </g>
      {OUTPUTS.map((o, i) => {
        const y = 30 + i * 48;
        return (
          <g key={o}>
            <path className="dk-flow" style={{ animationDelay: `${i * 0.25}s` }} d={`M430 150 C 500 150, 520 ${y + 18}, 580 ${y + 18}`} />
            <g className="dk-node out">
              <rect x="580" y={y} width="160" height="36" rx="10" />
              <text x="660" y={y + 23} className="dk-t">{o}</text>
            </g>
          </g>
        );
      })}
    </svg>
  );
}

function BeforeAfter() {
  const docs = [
    { x: 30, y: 40, t: 'SRS.docx', n: 'Orders' },
    { x: 190, y: 20, t: 'erd.png', n: 'Order' },
    { x: 60, y: 160, t: 'schema.sql', n: 'order_tbl' },
    { x: 210, y: 150, t: 'dfd.drawio', n: 'Purchase' },
  ];
  return (
    <div className="dk-split">
      <figure className="dk-panel bad">
        <figcaption>Today: separate files</figcaption>
        <svg className="dk-svg" viewBox="0 0 360 260" role="img" aria-label="Four separate documents that each name the same thing differently">
          <path className="dk-mismatch" d="M110 70 L230 52" /><path className="dk-mismatch" d="M110 80 L140 175" />
          <path className="dk-mismatch" d="M250 60 L260 160" />
          {docs.map((d) => (
            <g key={d.t} className="dk-doc">
              <rect x={d.x} y={d.y} width="120" height="62" rx="8" />
              <text x={d.x + 60} y={d.y + 26} className="dk-t-small">{d.t}</text>
              <text x={d.x + 60} y={d.y + 46} className="dk-t-strong">{d.n}</text>
            </g>
          ))}
          <text x="180" y="248" className="dk-t-bad">✕ same idea, four names, nothing checks them</text>
        </svg>
      </figure>
      <figure className="dk-panel good">
        <figcaption>With ArchFlow: one model</figcaption>
        <svg className="dk-svg" viewBox="0 0 360 260" role="img" aria-label="One design model feeds every document, so they all use the same names">
          {[['SRS', 50, 40], ['ERD', 310, 40], ['SQL', 50, 190], ['DFD', 310, 190]].map(([t, x, y]) => (
            <path key={`f-${t}`} className="dk-flow" d={`M180 110 L${x} ${y}`} />
          ))}
          <g className="dk-node core"><circle cx="180" cy="110" r="46" /><text x="180" y="106" className="dk-t-strong">Order</text><text x="180" y="124" className="dk-t-small">one model</text></g>
          {[['SRS', 50, 40], ['ERD', 310, 40], ['SQL', 50, 190], ['DFD', 310, 190]].map(([t, x, y]) => (
            <g key={t} className="dk-node out"><rect x={x - 36} y={y - 18} width="72" height="36" rx="9" /><text x={x} y={y + 5} className="dk-t">{t}</text></g>
          ))}
          <text x="180" y="248" className="dk-t-good">✓ every document says "Order", checked automatically</text>
        </svg>
      </figure>
    </div>
  );
}

function Steps() {
  const steps = [
    { n: '1', t: 'Describe', d: 'Type your idea. Choose the diagrams, DFD levels and SRS standard.', icon: (
      <svg viewBox="0 0 64 64" aria-hidden="true"><rect x="8" y="12" width="48" height="32" rx="8" /><path d="M20 44 L16 54 L30 44" /><path d="M18 24 H46 M18 32 H38" /></svg>) },
    { n: '2', t: 'Refine in chat', d: 'Ask why something is designed that way, or ask for a change. It updates every document.', icon: (
      <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="20" /><path d="M24 32 L30 38 L42 26" /></svg>) },
    { n: '3', t: 'Export', d: 'Download an editable Word file, a PDF or a web page, or share a read-only link.', icon: (
      <svg viewBox="0 0 64 64" aria-hidden="true"><path d="M18 8 H38 L48 18 V56 H18 Z" /><path d="M38 8 V18 H48" /><path d="M33 26 V44 M25 37 L33 45 L41 37" /></svg>) },
  ];
  return (
    <ol className="dk-steps">
      {steps.map((s) => (
        <li key={s.n} className="dk-step">
          <div className="dk-step-icon">{s.icon}</div>
          <div className="dk-step-n">{s.n}</div>
          <h3>{s.t}</h3>
          <p>{s.d}</p>
        </li>
      ))}
    </ol>
  );
}

const THUMBS = {
  srs: <g><rect x="14" y="10" width="72" height="80" rx="4" /><path d="M24 26 H70 M24 38 H76 M24 50 H62 M24 62 H72 M24 74 H58" /></g>,
  erd: <g><rect x="6" y="20" width="36" height="30" rx="3" /><rect x="58" y="50" width="36" height="30" rx="3" /><path d="M42 35 H50 V65 H58" /><path d="M52 60 L58 65 L52 70" /></g>,
  sql: <g><path d="M12 22 H60 M12 36 H80 M20 50 H72 M20 64 H64 M12 78 H34" /><path d="M8 14 L4 50 L8 86" /></g>,
  cls: <g><rect x="26" y="8" width="48" height="36" rx="3" /><path d="M26 20 H74 M26 32 H74" /><rect x="8" y="62" width="34" height="28" rx="3" /><rect x="58" y="62" width="34" height="28" rx="3" /><path d="M50 44 V54 M25 54 H75 M25 54 V62 M75 54 V62" /></g>,
  usecase: <g><circle cx="16" cy="30" r="6" /><path d="M16 36 V56 M8 44 H24 M16 56 L9 68 M16 56 L23 68" /><ellipse cx="66" cy="30" rx="24" ry="10" /><ellipse cx="66" cy="66" rx="24" ry="10" /><path d="M24 44 L42 32 M24 48 L42 64" /></g>,
  seq: <g><rect x="8" y="8" width="24" height="12" rx="2" /><rect x="68" y="8" width="24" height="12" rx="2" /><path d="M20 20 V92 M80 20 V92" strokeDasharray="4 4" /><path d="M20 40 H76 M80 60 H24" /><path d="M70 36 L76 40 L70 44 M30 56 L24 60 L30 64" /></g>,
  dfd: <g><rect x="4" y="38" width="22" height="22" /><circle cx="52" cy="49" r="16" /><path d="M74 38 H96 M74 60 H96" /><path d="M26 49 H36 M68 49 H80" /></g>,
  arch: <g><rect x="34" y="6" width="32" height="16" rx="3" /><rect x="10" y="40" width="32" height="16" rx="3" /><rect x="58" y="40" width="32" height="16" rx="3" /><path d="M30 74 a20 6 0 0 0 40 0 v12 a20 6 0 0 1 -40 0 Z" /><path d="M50 22 V30 H26 V40 M50 30 H74 V40 M26 56 V68 H44 M74 56 V68 H56" /></g>,
};

function Outputs() {
  const items = [
    ['srs', 'SRS document', 'IEEE 830 · 29148 · Agile'],
    ['erd', 'ER diagram', "Crow's-foot notation"],
    ['sql', 'SQL schema', 'Tables, keys, indexes'],
    ['cls', 'Class diagram', 'UML 2.5'],
    ['usecase', 'Use case diagram', 'UML 2.5'],
    ['seq', 'Sequence diagram', 'UML 2.5'],
    ['dfd', 'Data flow diagrams', 'Levels 0 · 1 · 2'],
    ['arch', 'Architecture (HLD)', 'With capacity & scaling'],
  ];
  return (
    <ul className="dk-outputs">
      {items.map(([k, t, s]) => (
        <li key={k} className="dk-output">
          <svg viewBox="0 0 100 100" aria-hidden="true">{THUMBS[k]}</svg>
          <strong>{t}</strong>
          <span>{s}</span>
        </li>
      ))}
    </ul>
  );
}

function DfdLevels() {
  return (
    <div className="dk-levels">
      <figure className="dk-level">
        <figcaption><b>Level 0</b> Context: the whole system as one process</figcaption>
        <svg className="dk-svg" viewBox="0 0 240 170" role="img" aria-label="Level 0: Student and Librarian exchange data with one system process">
          <rect x="8" y="30" width="58" height="30" className="dk-ext" /><text x="37" y="50" className="dk-t-small">Student</text>
          <rect x="8" y="110" width="58" height="30" className="dk-ext" /><text x="37" y="130" className="dk-t-small">Librarian</text>
          <circle cx="170" cy="85" r="46" className="dk-proc hl" /><text x="170" y="82" className="dk-t-small">0</text><text x="170" y="98" className="dk-t-small">Library System</text>
          <path className="dk-flow" d="M66 45 L126 70" /><path className="dk-flow" d="M66 125 L126 100" />
        </svg>
      </figure>
      <div className="dk-zoom" aria-hidden="true">→</div>
      <figure className="dk-level">
        <figcaption><b>Level 1</b> Main processes and data stores</figcaption>
        <svg className="dk-svg" viewBox="0 0 240 170" role="img" aria-label="Level 1: processes 1.0 to 3.0 with data stores D1 and D2">
          {[['1.0', 50, 45, true], ['2.0', 120, 45], ['3.0', 190, 45]].map(([n, x, y, hl]) => (
            <g key={n}><circle cx={x} cy={y} r="26" className={`dk-proc ${hl ? 'hl' : ''}`} /><text x={x} y={y + 4} className="dk-t-small">{n}</text></g>
          ))}
          <path d="M40 130 H110 M40 152 H110" className="dk-store" /><text x="75" y="145" className="dk-t-small">D1 Books</text>
          <path d="M140 130 H210 M140 152 H210" className="dk-store" /><text x="175" y="145" className="dk-t-small">D2 Loans</text>
          <path className="dk-flow" d="M50 71 L70 128" /><path className="dk-flow" d="M120 71 L170 128" /><path className="dk-flow" d="M76 45 H94" /><path className="dk-flow" d="M146 45 H164" />
        </svg>
      </figure>
      <div className="dk-zoom" aria-hidden="true">→</div>
      <figure className="dk-level">
        <figcaption><b>Level 2</b> Process 1.0 in detail</figcaption>
        <svg className="dk-svg" viewBox="0 0 240 170" role="img" aria-label="Level 2: process 1.0 broken into 1.1, 1.2 and 1.3">
          <rect x="6" y="8" width="228" height="154" rx="12" className="dk-frame" />
          {[['1.1', 50, 60], ['1.2', 120, 110], ['1.3', 190, 60]].map(([n, x, y]) => (
            <g key={n}><circle cx={x} cy={y} r="24" className="dk-proc hl" /><text x={x} y={y + 4} className="dk-t-small">{n}</text></g>
          ))}
          <path className="dk-flow" d="M70 74 L100 98" /><path className="dk-flow" d="M140 98 L170 74" />
        </svg>
      </figure>
    </div>
  );
}

// ✓ documented on the product's public pages · ◐ partial or paid tier · — not documented
const TOOLS = [
  { name: 'ArchFlow', built: 'Complete software design documents', us: true },
  { name: 'Eraser', built: 'Diagrams & docs for engineering teams', url: 'https://www.eraser.io' },
  { name: 'Lucidchart', built: 'Visual collaboration & diagramming', url: 'https://www.lucidchart.com' },
  { name: 'Mermaid Chart', built: 'Diagrams as code', url: 'https://www.mermaidchart.com' },
  { name: 'ChatGPT', built: 'General-purpose AI assistant', url: 'https://chatgpt.com' },
];
const ROWS = [
  ['Text → diagrams', ['yes', 'yes', 'yes', 'yes', 'part']],
  ['Full SRS to IEEE 830 / 29148 / Agile', ['yes', 'part', 'no', 'no', 'part']],
  ['SRS, ERD, SQL & DFDs from one linked model', ['yes', 'no', 'no', 'no', 'no']],
  ['Levelled DFDs (0 → 1 → 2) in one step', ['yes', 'no', 'no', 'no', 'no']],
  ['Editable Word document of the whole design', ['yes', 'no', 'no', 'no', 'part']],
  ['Design chat that edits every document at once', ['yes', 'no', 'no', 'no', 'part']],
];
const MARK = { yes: ['✓', 'Yes'], part: ['Partly', 'Partly or on paid plans'], no: ['—', 'Not documented'] };

function Compare() {
  return (
    <div className="dk-compare-wrap">
      <table className="dk-compare">
        <thead>
          <tr>
            <th scope="col"><span className="dk-sr">Feature</span></th>
            {TOOLS.map((t) => (
              <th key={t.name} scope="col" className={t.us ? 'us' : ''}>
                <span className="dk-tool">{t.url ? <a href={t.url} target="_blank" rel="noopener noreferrer">{t.name}</a> : t.name}</span>
                <span className="dk-built">{t.built}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([label, vals]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {vals.map((v, i) => (
                <td key={i} className={`${v} ${TOOLS[i].us ? 'us' : ''}`}><span aria-label={MARK[v][1]} title={MARK[v][1]}>{MARK[v][0]}</span></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="dk-footnote">✓ documented · Partly = partly, or only on paid plans · — not documented. Based on each product's public pages, December 2026.</p>
    </div>
  );
}

function Standards() {
  const items = [
    ['ISO/IEC/IEEE 29148', '2018', 'Requirements engineering: the current international SRS standard'],
    ['IEEE 830', '1998', 'The classic SRS layout used in most coursework'],
    ['Agile user stories', '', '"As a …, I want …, so that …" with acceptance criteria'],
    ['UML 2.5', 'OMG', 'Class, use case, sequence and activity diagrams'],
    ['Gane–Sarson DFD', '', 'Levelled data flow diagrams, Level 0 to 2'],
    ["Crow's-foot ERD", '', 'Entities, keys and cardinality'],
    ['SQL (PostgreSQL)', '', 'Executable schema with primary and foreign keys'],
  ];
  return (
    <ul className="dk-badges">
      {items.map(([n, y, d]) => (
        <li key={n} className="dk-badge">
          <div className="dk-badge-seal" aria-hidden="true">✓</div>
          <div><strong>{n}{y && <small> · {y}</small>}</strong><span>{d}</span></div>
        </li>
      ))}
    </ul>
  );
}

function Roadmap() {
  const cols = [
    ['Now', 'shipped', ['One model → SRS, ERD, SQL, UML, DFDs, architecture', 'DFD Levels 0, 1, 2 and three SRS standards', 'Design chat that answers and edits', 'Word, PDF and HTML export', 'Workspaces and share links', 'Feedback inbox and bug reports']],
    ['Next', 'building', ['Design Check: automatic validation score', 'Guided input with templates', "What's new: in-app updates"]],
    ['Later', 'planned', ['Team workspaces and real-time collaboration', 'Drag-and-drop diagram editor', 'Usage analytics for teams']],
  ];
  return (
    <div className="dk-roadmap">
      {cols.map(([t, kind, items]) => (
        <div key={t} className={`dk-lane ${kind}`}>
          <h3><span className="dk-dot" aria-hidden="true" />{t}</h3>
          <ul>{items.map((i) => <li key={i}>{i}</li>)}</ul>
        </div>
      ))}
    </div>
  );
}


function DeveloperCard({ onFeedback }) {
  const d = DEVELOPER;
  const initials = d.name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  const missing = !d.email && !Object.values(d.links).some(Boolean);
  return (
    <div className="dk-dev">
      <div className="dk-dev-photo">
        {d.photo ? <img src={d.photo} alt={d.name} /> : <span aria-hidden="true">{initials}</span>}
      </div>
      <div className="dk-dev-body">
        <h3>{d.name}</h3>
        <div className="dk-dev-role">{d.role}</div>
        <p>{d.bio}</p>
        <div className="dk-socials">
          {d.email && <a className="dk-social primary" href={`mailto:${d.email}`}>✉ {d.email}</a>}
          {SOCIALS.map(([k, label, path]) => (d.links[k] ? (
            <a key={k} className="dk-social" href={d.links[k]} target="_blank" rel="noopener noreferrer me" aria-label={`${d.name} on ${label}`}>
              <svg viewBox="0 0 24 24" aria-hidden="true">{path}</svg>{label}
            </a>
          ) : isLocal ? (
            <span key={k} className="dk-social placeholder" title="Add this link in src/data/developer.js">+ {label}</span>
          ) : null))}
          {isLocal && !d.email && <span className="dk-social placeholder" title="Add in src/data/developer.js">+ Email</span>}
        </div>
        {missing && isLocal && <p className="dk-dev-note">Preview: dashed buttons are placeholders. Add your links in <code>src/data/developer.js</code>; empty ones are hidden on the live site.</p>}
        <div className="dk-dev-actions">
          <button type="button" className="dk-btn ghost" onClick={onFeedback}>Send feedback or report a problem</button>
        </div>
      </div>
    </div>
  );
}

/* ── Page ────────────────────────────────────────────────────────────── */

export default function Deck({ onStart, onBack, onFeedback, initialSheet, colorMode, onToggleTheme }) {
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);

  // Open at a given sheet (e.g. "About the developer" links).
  useEffect(() => {
    if (!initialSheet) return;
    const el = rootRef.current?.querySelector(`#${initialSheet}`);
    if (el) el.scrollIntoView();
  }, [initialSheet]);

  // Highlight the chapter in view.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) setActive(SHEETS.findIndex((s) => s.id === e.target.id));
      });
    }, { root, threshold: 0.55 });
    root.querySelectorAll('.dk-sheet').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const go = (i) => {
    const idx = Math.max(0, Math.min(SHEETS.length - 1, i));
    rootRef.current?.querySelector(`#${SHEETS[idx].id}`)?.scrollIntoView({ behavior: 'smooth' });
  };

  // Keyboard: arrows / Page Up-Down / Home / End move between sheets.
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest('input, textarea, button, a')) return;
      if (['ArrowDown', 'PageDown', 'ArrowRight'].includes(e.key)) { e.preventDefault(); go(active + 1); }
      if (['ArrowUp', 'PageUp', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); go(active - 1); }
      if (e.key === 'Home') { e.preventDefault(); go(0); }
      if (e.key === 'End') { e.preventDefault(); go(SHEETS.length - 1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="dk-root" ref={rootRef}>
      <header className="dk-top">
        <button type="button" className="dk-brand" onClick={onBack} aria-label="ArchFlow home">
          <Logo size={26} showBackground /> <span>ArchFlow</span>
        </button>
        <div className="dk-progress" aria-hidden="true"><span style={{ width: `${((active + 1) / SHEETS.length) * 100}%` }} /></div>
        {onToggleTheme && <ThemeToggle colorMode={colorMode} onToggle={onToggleTheme} className="dk-theme" />}
        <button type="button" className="dk-btn" onClick={onStart}>Try ArchFlow</button>
      </header>

      <nav className="dk-rail" aria-label="Deck chapters">
        {SHEETS.map((s, i) => (
          <button key={s.id} type="button" className={i === active ? 'on' : ''} onClick={() => go(i)} aria-current={i === active ? 'step' : undefined}>
            <span className="dk-rail-dot" aria-hidden="true" /><span className="dk-rail-label">{s.label}</span>
          </button>
        ))}
      </nav>

      <Sheet index={0} eyebrow="Software design, generated" title={<>Describe a system.<br /><em>Get the whole design.</em></>}
        lead="ArchFlow turns one plain-language idea into a consistent set of design documents: requirements, UML and data-flow diagrams, database schema and architecture.">
        <Pipeline />
        <div className="dk-cta">
          <button type="button" className="dk-btn big" onClick={onStart}>Start designing, free</button>
          <button type="button" className="dk-btn ghost big" onClick={() => go(2)}>See how it works ↓</button>
        </div>
      </Sheet>

      <Sheet index={1} eyebrow="The problem" title="Design documents drift apart."
        lead="Requirements, ER diagrams, SQL and DFDs are usually made separately, by hand. One change, and they no longer agree.">
        <BeforeAfter />
      </Sheet>

      <Sheet index={2} eyebrow="How it works" title="Three steps, minutes instead of days." lead={null}>
        <Steps />
      </Sheet>

      <Sheet index={3} eyebrow="What you get" title="Eight artifacts from one description." lead="Each follows a recognised standard, and all of them come from the same design model.">
        <Outputs />
      </Sheet>

      <Sheet index={4} eyebrow="Levelled DFDs" title="Zoom from the whole system into one process."
        lead="ArchFlow draws the context diagram from the model itself, then the AI details each level using Gane–Sarson notation.">
        <DfdLevels />
      </Sheet>

      <Sheet index={5} eyebrow="Comparison" title="Others draw diagrams. ArchFlow delivers the design." wide
        lead="Great tools exist for drawing. ArchFlow's focus is a complete, linked, standards-based design package.">
        <Compare />
      </Sheet>

      <Sheet index={6} eyebrow="Standards" title="Built on standards your reviewer knows.">
        <Standards />
      </Sheet>

      <Sheet index={7} eyebrow="Roadmap" title="What's live, and what's coming next.">
        <Roadmap />
      </Sheet>

      <Sheet index={8} eyebrow="Pricing" title={PRICING.headline}>
        <div className="dk-price">
          <p>{PRICING.detail}</p>
          <ul>{PRICING.points.map((p) => <li key={p}>{p}</li>)}</ul>
          <button type="button" className="dk-btn big" onClick={onStart}>Create a free account</button>
        </div>
      </Sheet>

      <Sheet index={9} eyebrow="About the developer" title="The person behind ArchFlow.">
        <DeveloperCard onFeedback={onFeedback} />
      </Sheet>
    </div>
  );
}
