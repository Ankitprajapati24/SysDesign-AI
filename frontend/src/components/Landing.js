import React, { useEffect, useRef, useState } from 'react';
import Logo from './Logo';
import GoogleButton from './GoogleButton';
import { SOCIALS } from './SocialLinks';
import { DEVELOPER } from '../data/developer';
import { SHOTS, TICKER, LIQUID_MAP } from './landingArt';
import './Landing.css';

const isLocal = typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname);
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const Icon = ({ children }) => <svg viewBox="0 0 24 24" aria-hidden="true">{children}</svg>;

const WHO = [
  ['Students', 'Final-year and course projects with an SRS and diagrams your guide can review.', 'Start your project', <><path d="M22 10 12 5 2 10l10 5 10-5Z" /><path d="M6 12v5c3.3 2.3 8.7 2.3 12 0v-5" /><path d="M22 10v5" /></>],
  ['Teachers', 'Show a complete, standards-based example design for any topic in class.', 'Create an example', <><path d="M2 4h20" /><path d="M4 4v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V4" /><path d="M12 15v3" /><path d="m8 21 4-3 4 3" /><path d="M8 11l3-3 2 2 3-3" /></>],
  ['Founders', 'Turn an idea into a clear spec and architecture before you hire or build.', 'Plan your MVP', <><path d="M4.5 16.5c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.2 2.2 0 0 0-2.9-.1Z" /><path d="m12 15-3-3a22 22 0 0 1 2-3.9A12.9 12.9 0 0 1 22 2c0 2.7-.8 7.5-6 11a22.4 22.4 0 0 1-4 2Z" /><path d="M9 12H4s.6-3 2-4c1.6-1.1 5 0 5 0" /><path d="M12 15v5s3-.6 4-2c1.1-1.6 0-5 0-5" /></>],
  ['Developers', 'Get the ERD, SQL schema and sequence flows to start coding with confidence.', 'Design a service', <><path d="m16 18 6-6-6-6" /><path d="m8 6-6 6 6 6" /><path d="m14 4-4 16" /></>],
  ['Business analysts', 'Requirements, use cases and acceptance criteria in a format stakeholders know.', 'Write requirements', <><rect x="8" y="2" width="8" height="4" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="m9 14 2 2 4-4" /></>],
  ['Teams', 'One shared design in a workspace, exported to Word for reviews and sign-off.', 'Set up a workspace', <><circle cx="9" cy="7" r="4" /><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2" /><path d="M16 3.1a4 4 0 0 1 0 7.8" /><path d="M22 21v-2a4 4 0 0 0-3-3.9" /></>],
];

const WHY = [
  ['One linked model', 'SRS, ERD, SQL and diagrams come from the same design, so names never disagree.', <><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7.1l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7.1l1.7-1.7" /></>],
  ['Standards built in', 'IEEE 830, ISO/IEC/IEEE 29148 or Agile stories; UML 2.5; Gane–Sarson DFDs.', <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></>],
  ['Levelled DFDs', 'Level 0 context, Level 1 processes and Level 2 detail, generated together.', <><path d="M12 2 2 7l10 5 10-5-10-5Z" /><path d="m2 17 10 5 10-5" /><path d="m2 12 10 5 10-5" /></>],
  ['Chat that edits everything', 'Ask "add a wallet" and every document updates. Ask "why?" and get an answer.', <><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" /><path d="M8 9h8" /><path d="M8 13h5" /></>],
  ['Editable Word export', 'A real .docx with headings, tables and diagrams, ready to edit and submit.', <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6" /><path d="M8 13h8" /><path d="M8 17h6" /></>],
  ['Free while in beta', 'Every feature, with fair daily limits. No credit card.', <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13" /><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" /><path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5" /></>],
];

const FILE_PATHS = <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6" /></>;
const Chips = ({ items, on = [] }) => (
  <div className="chips">{items.map((c) => <span key={c} className={`chip ${on.includes(c) ? 'on' : ''}`}>{c}</span>)}</div>
);

// The 6-step process. Each screen is a small picture of the real ArchFlow screen for that step.
const STEPS = [
  {
    title: 'Describe your idea', tag: 'STEP 1 · 30 SECONDS', win: 'New project',
    desc: 'Write one or two sentences about what the system should do.',
    screen: (<>
      <div className="m-input">A college library system where students borrow books, librarians manage fines, and reminders go out by email.<span className="caret" /></div>
      <div className="m-row"><span className="m-label">15 designs left today</span><span className="m-btn">Generate design →</span></div>
    </>),
  },
  {
    title: 'Choose your outputs', tag: 'STEP 2 · OPTIONAL', win: 'What to generate',
    desc: 'Pick the documents and diagrams, the DFD levels and the SRS standard.',
    screen: (<>
      <div className="m-label">Documents &amp; diagrams</div>
      <Chips items={['SRS', 'ER diagram', 'SQL', 'Class', 'Sequence', 'Activity', 'DFD', 'Architecture']} on={['SRS', 'ER diagram', 'SQL', 'Sequence', 'DFD', 'Architecture']} />
      <div className="m-label">DFD levels</div>
      <Chips items={['Level 0 · Context', 'Level 1', 'Level 2']} on={['Level 0 · Context', 'Level 1']} />
      <div className="m-label">SRS standard</div>
      <Chips items={['IEEE 29148', 'IEEE 830', 'Agile stories']} on={['IEEE 29148']} />
    </>),
  },
  {
    title: 'AI designs the system', tag: 'STEP 3 · ~20 SECONDS', win: 'Generating',
    desc: 'One design model is created, then every document is drawn from it.',
    screen: (<>
      <div className="m-list">
        <div className="m-item"><span className="ok">✓</span>Requirements<small>12 functional · 6 quality</small></div>
        <div className="m-item"><span className="ok">✓</span>Entities &amp; relationships<small>7 tables</small></div>
        <div className="m-item"><span className="ok">✓</span>Architecture<small>9 components</small></div>
        <div className="m-item"><span className="run" />Diagrams<small>DFD Level 1…</small></div>
      </div>
      <div className="m-progress"><span /></div>
    </>),
  },
  {
    title: 'Refine in chat', tag: 'STEP 4 · AS NEEDED', win: 'Design chat',
    desc: 'Ask questions or request changes; every document updates together.',
    screen: (<>
      <div className="bubble u">Add a wallet for refunds</div>
      <div className="bubble a">Added a <b>Wallet</b> entity, a refund requirement (FR-13), the <b>wallets</b> SQL table, and a refund flow in the DFD.</div>
      <Chips items={['+ SRS', '+ ERD', '+ SQL', '+ DFD']} on={['+ SRS', '+ ERD', '+ SQL', '+ DFD']} />
    </>),
  },
  {
    title: 'Check the design', tag: 'STEP 5 · COMING SOON', win: 'Design check',
    desc: 'An automatic design check will score the design and flag issues to fix.',
    screen: (
      <div className="m-score">
        <div className="ring"><b>86</b></div>
        <div className="m-issues">
          <div className="m-issue"><span className="dot" />NFR-03 says "fast": add a measurable target<em>Fix with chat</em></div>
          <div className="m-issue"><span className="dot" />DFD process 3.0 has no output<em>Fix with chat</em></div>
          <div className="m-issue"><span className="dot" />Index missing on loans.user_id<em>Fix with chat</em></div>
        </div>
      </div>
    ),
  },
  {
    title: 'Export & share', tag: 'STEP 6 · ONE CLICK', win: 'Export',
    desc: 'Download Word, PDF or HTML, or share a read-only link.',
    screen: (<>
      <div className="m-files">
        <div className="m-file on"><Icon>{FILE_PATHS}<path d="M8 13l1.5 5 2.5-4 2.5 4 1.5-5" /></Icon>Word<small>.docx</small></div>
        <div className="m-file"><Icon>{FILE_PATHS}<path d="M8 17h8M8 13h8" /></Icon>PDF<small>print-ready</small></div>
        <div className="m-file"><Icon>{FILE_PATHS}<path d="m9 13-2 2 2 2M15 13l2 2-2 2" /></Icon>HTML<small>web page</small></div>
        <div className="m-file"><Icon><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7.1l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7.1l1.7-1.7" /></Icon>Link<small>read-only</small></div>
      </div>
      <div className="m-row"><span className="m-label">CampusRead_Library_Design.docx</span><span className="m-btn">Download ↓</span></div>
    </>),
  },
];

// FAQ answers describe what ArchFlow really does today.
const FAQ = {
  'Product': [
    ['What does ArchFlow generate?', 'From one description: an SRS, ER diagram, SQL schema, class, use case, sequence and activity diagrams, a flowchart, DFDs (Levels 0, 1 and 2) and a high-level architecture with capacity estimates. You choose which ones.'],
    ['Can I edit the results?', 'Yes. Ask for changes in the chat ("add a wallet", "use MongoDB") and every document updates together, or edit any diagram source directly. Download an editable Word file for final touches.'],
    ['How accurate is it?', "Most documents are drawn from one checked design model, so they stay consistent. AI can still make mistakes, so review the design like you would a teammate's work. An automatic design check is coming next."],
  ],
  'Standards': [
    ['Which SRS standards are supported?', 'ISO/IEC/IEEE 29148:2018 (default), the classic IEEE 830-1998 layout, or Agile user stories with acceptance criteria.'],
    ['Which diagram notations are used?', "UML 2.5 for class, use case, sequence and activity diagrams; Gane–Sarson for DFDs; Crow's-foot for the ER diagram; PostgreSQL-style SQL."],
  ],
  'Privacy & data': [
    ['Is my project private?', 'Other users can\'t see your projects unless you create a read-only share link. The ArchFlow team may open a project only to fix a problem with it, for example when a generation fails.'],
    ['Which AI is used?', 'Your description is sent to Google Gemini (with Groq as a backup) to generate the design. Do not include passwords or personal data in descriptions.'],
  ],
  'Account & limits': [
    ['Is it free?', 'Yes, during the beta: up to 3 projects, 15 AI designs or edits and 80 chat messages per day, Word/PDF/HTML export and share links.'],
    ['Do I need an account?', 'To generate designs, yes: a free account takes under a minute. You can look around the app as a guest first.'],
  ],
};

const PRODUCT = ['SRS generator', 'UML & DFD diagrams', 'Database (ERD + SQL)', 'Architecture (HLD)', 'Word · PDF · HTML export'];

// Draws the "wired" footer: curves from the ArchFlow card to each link, from Product and
// Contact to their items, and down to each social icon. Hovering an item lights its wire.
function useWires(gridRef, svgRef, coreRef) {
  useEffect(() => {
    const grid = gridRef.current, svg = svgRef.current, core = coreRef.current;
    if (!grid || !svg || !core) return undefined;
    const NS = 'http://www.w3.org/2000/svg';
    let paths = [];
    const rel = (el) => {
      const g = grid.getBoundingClientRect(), b = el.getBoundingClientRect();
      return { x: b.left - g.left, y: b.top - g.top, w: b.width, h: b.height };
    };
    const curve = (x1, y1, x2, y2, vertical, late) => {
      if (vertical) { const my = (y1 + y2) / 2; return `M${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`; }
      if (late) { const tx = x2 - 46; return `M${x1} ${y1} H ${tx - 30} C ${tx + 10} ${y1}, ${tx} ${y2}, ${x2} ${y2}`; }
      const mx = x1 + (x2 - x1) * 0.5; return `M${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
    };
    const add = (d, key, parent) => {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d); p.dataset.key = key; if (parent) p.dataset.parent = parent;
      svg.appendChild(p); paths.push(p);
    };
    const draw = () => {
      svg.replaceChildren(); paths = [];
      if (getComputedStyle(svg).display === 'none') return;
      const c = rel(core); const sx = c.x + c.w, sy = c.y + c.h / 2;
      const hub = document.createElementNS(NS, 'circle');
      hub.setAttribute('cx', sx); hub.setAttribute('cy', sy); hub.setAttribute('r', 3); svg.appendChild(hub);
      grid.querySelectorAll('[data-node^="n"]').forEach((a) => { const b = rel(a); add(curve(sx, sy, b.x, b.y + b.h / 2), a.dataset.node); });
      [['n3', 'p'], ['n7', 'c']].forEach(([from, prefix]) => {
        const f = rel(grid.querySelector(`[data-node="${from}"]`)); const fx = f.x + f.w + 6, fy = f.y + f.h / 2;
        grid.querySelectorAll(`[data-node^="${prefix}"]`).forEach((a) => {
          const b = rel(a); add(curve(fx, fy, b.x, b.y + b.h / 2, false, prefix === 'c'), a.dataset.node, from);
        });
      });
      const bx = c.x + c.w / 2, by = c.y + c.h;
      grid.querySelectorAll('[data-node^="s"]').forEach((a) => { const b = rel(a); add(curve(bx, by, b.x + b.w / 2, b.y, true), a.dataset.node); });
    };
    const light = (key) => {
      const child = paths.find((p) => p.dataset.key === key && p.dataset.parent);
      const parentKey = child && child.dataset.parent;
      paths.forEach((p) => p.classList.toggle('on', !!key && (p.dataset.key === key || p.dataset.parent === key || p.dataset.key === parentKey)));
      grid.querySelectorAll('.fcol .item').forEach((x) => x.classList.toggle('on', !!key && (x.dataset.node === key || x.dataset.node === parentKey)));
    };
    const onOver = (e) => { const a = e.target.closest('[data-node]'); light(a ? a.dataset.node : null); };
    const onLeave = () => light(null);
    grid.addEventListener('mouseover', onOver);
    grid.addEventListener('mouseleave', onLeave);
    const ro = new ResizeObserver(draw); ro.observe(grid);
    if (document.fonts) document.fonts.ready.then(draw);
    draw();
    return () => { ro.disconnect(); grid.removeEventListener('mouseover', onOver); grid.removeEventListener('mouseleave', onLeave); };
  }, [gridRef, svgRef, coreRef]);
}

export default function Landing({ onGetStarted, onGoogleSignIn, onOpenDeck, onFeedback, brandName = 'ArchFlow', colorMode, onToggleTheme }) {
  const [step, setStep] = useState(0);
  const [faqTab, setFaqTab] = useState(0);
  const [showFab, setShowFab] = useState(false);
  const gridRef = useRef(null), svgRef = useRef(null), coreRef = useRef(null);
  useWires(gridRef, svgRef, coreRef);

  useEffect(() => {
    const onScroll = () => setShowFab(window.scrollY > 700);
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const light = colorMode === 'light';
  const behavior = () => (reducedMotion() ? 'auto' : 'smooth');
  const toTop = () => window.scrollTo({ top: 0, behavior: behavior() });
  // In-page links scroll without changing the URL (the app uses the path for routing).
  const jump = (id) => (e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: behavior() }); };
  const start = () => onGetStarted('register');
  const [googleError, setGoogleError] = useState('');
  const feedback = (kind) => onFeedback && onFeedback(kind);

  const d = DEVELOPER;
  const socials = [
    ...(d.email ? [['email', 'Email', `mailto:${d.email}`, <path key="e" d="M2 5h20v14H2zm2 2v.5l8 5 8-5V7zm16 2.8-8 5-8-5V17h16z" />]] : []),
    ...SOCIALS.filter(([k]) => d.links[k]).map(([k, label, path]) => [k, label, d.links[k], path]),
  ];
  const missing = isLocal ? SOCIALS.filter(([k]) => !d.links[k]) : [];
  const cur = STEPS[step];
  const faqNames = Object.keys(FAQ);

  return (
    <div className={`lp ${light ? 'light' : ''}`}>
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <filter id="lp-liquid" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage href={LIQUID_MAP} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="map" />
          <feGaussianBlur in="SourceGraphic" stdDeviation="3.2" result="soft" />
          <feDisplacementMap in="soft" in2="map" scale="46" xChannelSelector="R" yChannelSelector="G" result="bent" />
          <feColorMatrix in="bent" type="saturate" values="1.7" />
        </filter>
      </svg>

      <nav className="lp-nav" aria-label="Main">
        <div className="bar glass liquid">
          <button type="button" className="brand" onClick={toTop} aria-label={`${brandName}, back to top`}><Logo size={30} animate="intro" /> <span className="brand-name">{brandName}</span></button>
          <div className="links">
            <a href="#how" onClick={jump('how')}>How it works</a>
            <a href="#who" onClick={jump('who')}>Who it's for</a>
            <a href="#compare" onClick={jump('compare')}>Compare</a>
            <a href="#faq" onClick={jump('faq')}>FAQ</a>
            <button type="button" onClick={() => onOpenDeck()}>Pitch deck</button>
          </div>
          <div className="right">
            <button type="button" className="theme-btn" onClick={onToggleTheme}
              aria-label={light ? 'Switch to dark mode' : 'Switch to light mode'} title={light ? 'Dark mode' : 'Light mode'}>
              {light ? (
                <svg viewBox="0 0 32 32" aria-hidden="true"><defs><mask id="lp-crescent"><rect width="32" height="32" fill="#fff" /><circle cx="15" cy="16" r="6.4" fill="#000" /><circle cx="18" cy="14" r="5.6" fill="#fff" /></mask></defs><g mask="url(#lp-crescent)" fill="#15171b"><rect x="6" y="6" width="20" height="20" rx="2" /><rect x="6" y="6" width="20" height="20" rx="2" transform="rotate(45 16 16)" /></g></svg>
              ) : (
                <svg viewBox="0 0 32 32" aria-hidden="true"><defs><mask id="lp-ring"><rect width="32" height="32" fill="#fff" /><circle cx="16" cy="16" r="6.2" fill="#000" /><circle cx="16" cy="16" r="3.6" fill="#fff" /></mask></defs><g mask="url(#lp-ring)" fill="#f4efe6"><rect x="6" y="6" width="20" height="20" rx="2" /><rect x="6" y="6" width="20" height="20" rx="2" transform="rotate(45 16 16)" /></g></svg>
              )}
            </button>
            <button type="button" className="btn ghost" onClick={() => onGetStarted('login')}>Sign in</button>
            <button type="button" className="btn primary" onClick={start}>Start free</button>
          </div>
        </div>
      </nav>

      <header className="hero">
        <div className="wrap">
          <h1>Describe your system.<br /><em>Get the complete design.</em></h1>
          <p className="lead">ArchFlow turns one plain-language idea into an IEEE-standard SRS, UML and data-flow diagrams, an ER diagram, a SQL schema and the architecture, all linked and consistent.</p>
          {/* Google-first sign-up: one click creates a free account */}
          <div className="cta-row signup-row">
            <div className="google-cta"><GoogleButton size="big" colorMode={colorMode} text="continue_with" onSuccess={onGoogleSignIn} onError={setGoogleError} /></div>
            <button type="button" className="btn ghost" onClick={start}>Sign up with email</button>
          </div>
          {googleError && <p className="google-cta-error" role="alert">{googleError}</p>}
          <p className="cta-sub">Free during beta · No credit card · <a href="#how" onClick={jump('how')}>See how it works ↓</a></p>
        </div>
        <div className="strip" aria-label="Examples of what ArchFlow generates">
          <div className="strip-track">
            {[...SHOTS, ...SHOTS].map(([tag, title, sub, art], i) => (
              <div key={i} className={`shot glass ${i % 3 === 1 ? 'tall' : ''}`} aria-hidden={i >= SHOTS.length}>
                <div className="shot-head"><i /><i /><i /><span>{tag}</span></div>
                <svg viewBox="0 0 200 210" aria-hidden="true" dangerouslySetInnerHTML={{ __html: art }} />
                <div className="shot-title">{title}</div>
                <div className="shot-sub">{sub}</div>
              </div>
            ))}
          </div>
        </div>
      </header>

      <div className="ticker" aria-hidden="true">
        <div className="ticker-track">{[...TICKER, ...TICKER].map((t, i) => <span key={i}>{t}</span>)}</div>
      </div>

      <section id="who">
        <div className="wrap">
          <div className="eyebrow">Made for builders</div>
          <h2 className="sec">One tool. Different goals.</h2>
          <p className="sub">From a final-year project to a startup MVP: a complete, reviewable design in minutes instead of days.</p>
          <div className="grid6">
            {WHO.map(([title, text, cta, icon], i) => (
              <div className="who" key={title}>
                <div className="n">0{i + 1} / FOR</div>
                <div className="icon"><Icon>{icon}</Icon></div>
                <h3>{title}</h3>
                <p>{text}</p>
                <button type="button" className="go" onClick={start}>{cta} →</button>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="alt">
        <div className="wrap">
          <div className="eyebrow">The process</div>
          <h2 className="sec">From idea to export in 6 steps.</h2>
          <p className="sub">Click a step to see what happens.</p>
          <div className="process">
            <div className="steps" role="tablist" aria-label="Steps">
              {STEPS.map((s, i) => (
                <button key={s.title} type="button" role="tab" aria-selected={i === step} className={`step ${i === step ? 'on' : ''}`} onClick={() => setStep(i)}>
                  <span className="num">{i + 1}</span>
                  <span><b>{s.title}</b><small>{s.tag}</small></span>
                </button>
              ))}
            </div>
            <div className="stage glass" role="tabpanel">
              <div className="tag">{cur.tag}</div>
              <h3>{cur.title}</h3>
              <p>{cur.desc}</p>
              <div className="mock" aria-hidden="true">
                <div className="mock-bar"><i /><i /><i /><span>ARCHFLOW · {cur.win.toUpperCase()}</span></div>
                <div className="mock-body">{cur.screen}</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="why">
        <div className="wrap">
          <div className="eyebrow">Why ArchFlow</div>
          <h2 className="sec">Six things we do differently.</h2>
          <p className="sub">Less copying between documents, more confidence in the design.</p>
          <div className="why">
            {WHY.map(([title, text, icon]) => (
              <div key={title}><div className="k"><Icon>{icon}</Icon></div><h3>{title}</h3><p>{text}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section id="compare" className="flush">
        <div className="wrap">
          <div className="eyebrow">The smarter way</div>
          <h2 className="sec">More design. Less copy-paste.</h2>
          <p className="sub">ArchFlow compared with the usual ways of making design documents.</p>
          <div className="cmp">
            <table>
              <thead><tr><th><span className="sr-only">Feature</span></th><th className="us">ArchFlow</th><th>By hand<br /><small>Word + drawing tools</small></th><th>General AI chat</th><th>Diagram tools</th></tr></thead>
              <tbody>
                <tr><th>Time to a first full design</th><td className="us yes">Minutes</td><td className="no">Days</td><td className="meh">Hours of prompting</td><td className="meh">Hours</td></tr>
                <tr><th>Complete SRS (IEEE 830 / 29148 / Agile)</th><td className="us yes">✓</td><td className="meh">You write it</td><td className="meh">Text only</td><td className="no">—</td></tr>
                <tr><th>ERD, SQL &amp; DFDs consistent with the SRS</th><td className="us yes">✓ Automatic</td><td className="meh">Manual checking</td><td className="no">—</td><td className="no">—</td></tr>
                <tr><th>Levelled DFDs (0 → 1 → 2)</th><td className="us yes">✓</td><td className="meh">Draw each yourself</td><td className="meh">Partly</td><td className="meh">Draw each yourself</td></tr>
                <tr><th>Change once, update everywhere</th><td className="us yes">✓ Via chat</td><td className="no">—</td><td className="no">—</td><td className="no">—</td></tr>
                <tr><th>Editable Word document</th><td className="us yes">✓</td><td className="yes">✓</td><td className="meh">Partly</td><td className="meh">Images only</td></tr>
              </tbody>
            </table>
            <div className="note">"Diagram tools" = general diagramming apps; "General AI chat" = assistants like ChatGPT. Comparison of typical workflows.</div>
          </div>
        </div>
      </section>

      <section id="faq" className="flush">
        <div className="wrap">
          <div className="eyebrow">FAQ</div>
          <h2 className="sec">Questions? Answered.</h2>
          <p className="sub">Can't find yours? <button type="button" onClick={() => feedback('idea')}>Ask us</button> and we'll reply.</p>
          <div className="faq">
            <div className="tabs" role="tablist" aria-label="FAQ topics">
              {faqNames.map((n, i) => (
                <button key={n} type="button" role="tab" aria-selected={i === faqTab} className={`tab ${i === faqTab ? 'on' : ''}`} onClick={() => setFaqTab(i)}>{n}</button>
              ))}
            </div>
            <div role="tabpanel">
              {FAQ[faqNames[faqTab]].map(([q, a], j) => (
                <details className="qa" key={q} open={j === 0}><summary>{q}</summary><p>{a}</p></details>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="flush">
        <div className="wrap">
          <div className="final-wrap"><div className="final glass">
            <div className="eyebrow">Start now</div>
            <h2>Design your first system, free.</h2>
            <p>Describe it in one sentence. Get the SRS, diagrams, database and architecture in minutes.</p>
            <div className="cta-row">
              <div className="google-cta"><GoogleButton size="big" colorMode={colorMode} text="continue_with" onSuccess={onGoogleSignIn} onError={setGoogleError} /></div>
              <button type="button" className="btn ghost" onClick={start}>Sign up with email</button>
            </div>
          </div></div>
        </div>
      </section>

      <button type="button" className={`fab ${showFab ? 'show' : ''}`} onClick={toTop} aria-label="Back to top" title="Back to top" tabIndex={showFab ? 0 : -1}>
        <svg viewBox="0 0 200 200" aria-hidden="true"><rect x="22" y="22" width="156" height="156" rx="44" fill="#FAF9F6" /><rect x="72" y="42" width="28" height="90" rx="14" transform="rotate(-30 86 87)" fill="#F3EFE9" stroke="#e6ded3" strokeWidth="2" /><rect x="98" y="32" width="28" height="110" rx="14" transform="rotate(30 112 87)" fill="#919BFC" /><path d="M90 92 C90 92 72 120 72 138 C72 150 80 158 92 158 C104 158 112 150 112 138 C112 120 90 92 90 92 Z" fill="#0C1126" /></svg>
      </button>

      <footer className="wired">
        <div className="wrap">
          <div className="fgrid" ref={gridRef}>
            <svg className="wires" ref={svgRef} aria-hidden="true" />
            <div>
              <div className="core glass" ref={coreRef}>
                <div className="core-top"><span>DESIGN ENGINE</span><span>v2.0</span></div>
                <div className="core-brand">{brandName} <span className="tag">BETA</span></div>
                <p>Describe a system. Get the complete design: SRS, UML and data-flow diagrams, database and architecture.</p>
              </div>
              {(socials.length > 0 || missing.length > 0) && (
                <div className="socials">
                  {socials.map(([k, label, href, path], i) => (
                    <a key={k} href={href} data-node={`s${i}`} aria-label={`${d.name} on ${label}`} title={label}
                      {...(k === 'email' ? {} : { target: '_blank', rel: 'noopener noreferrer me' })}>
                      <svg viewBox="0 0 24 24" aria-hidden="true">{path}</svg>
                    </a>
                  ))}
                  {missing.map(([k, label, path]) => (
                    <span key={k} className="placeholder" title={`Preview only: add your ${label} link in src/data/developer.js (hidden on the live site)`}>
                      <svg viewBox="0 0 24 24" aria-hidden="true">{path}</svg>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="fcol">
              <h4>NAVIGATION</h4>
              <button type="button" className="item" data-node="n0" onClick={toTop}>Home</button>
              <a className="item" href="#how" data-node="n1" onClick={jump('how')}>How it works</a>
              <a className="item" href="#who" data-node="n2" onClick={jump('who')}>Who it's for</a>
              <a className="item" href="#why" data-node="n3" onClick={jump('why')}>Product</a>
              <a className="item" href="#compare" data-node="n4" onClick={jump('compare')}>Compare</a>
              <a className="item" href="#faq" data-node="n5" onClick={jump('faq')}>FAQ</a>
              <button type="button" className="item" data-node="n6" onClick={() => onOpenDeck()}>Pitch deck</button>
              <button type="button" className="item" data-node="n7" onClick={() => onOpenDeck('developer')}>Contact</button>
            </div>
            <div className="fcol">
              <h4>PRODUCT</h4>
              {PRODUCT.map((p, i) => <span key={p} className="item sans" data-node={`p${i}`}>{p}</span>)}
            </div>
            <div className="fcol">
              <h4>CONTACT</h4>
              <button type="button" className="item sans" data-node="c0" onClick={() => onOpenDeck('developer')}>About the developer</button>
              <button type="button" className="item sans" data-node="c1" onClick={() => feedback('idea')}>Send feedback</button>
              <button type="button" className="item sans" data-node="c2" onClick={() => feedback('bug')}>Report a problem</button>
              <button type="button" className="cta-mini" onClick={start}>Start designing, free →</button>
            </div>
          </div>
          <div className="fbottom"><span>© 2026 {brandName} · Built by {d.name}</span><span className="flegal"><a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms of Service</a></span><span>Made for students, developers and teams</span></div>
        </div>
      </footer>
    </div>
  );
}
