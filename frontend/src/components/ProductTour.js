import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import './ProductTour.css';

// Onboarding, following common product-tour guidance (Appcues, Chameleon, NN/g):
// - the first tour is SHORT (4 steps) and has ONE goal: the user's first design,
//   so it ends with an action ("Use this example"), not more reading;
// - tips about refining and exporting wait until there is a design to refine
//   ("contextual help": shown when it becomes useful, not up front);
// - every tour can be skipped, shows progress, and can be replayed from the sidebar.
// Steps whose part is not on screen (e.g. a hidden panel on phones) are shown
// as a centred card instead, so the tour never points at nothing.
export const FIRST_TOUR = [
  {
    target: null,
    title: 'Welcome to ArchFlow 👋',
    text: 'Describe a software system in plain words and get a complete design: requirements (SRS), UML and data-flow diagrams, the database and the architecture. Let\'s make your first one. It takes about a minute.',
  },
  {
    target: '.chat-input-box',
    title: 'Start with one or two sentences',
    text: 'Say what the system does and who uses it. For example: a college library where students borrow books, librarians manage fines, and reminders go out by email.',
    action: { id: 'example', label: 'Use this example' },
  },
  {
    target: '.gen-options',
    title: 'Pick what you need',
    text: 'Everything is included by default. Open this to choose the documents and diagrams, the DFD levels (0, 1, 2) and the SRS standard.',
  },
  {
    target: '.artifacts-panel',
    title: 'Your design appears here',
    text: 'The SRS, diagrams, database and architecture open here as tabs. They all come from one design, so names always match.',
  },
];

// Shown once, right after the first design appears.
export const DESIGN_TIPS = [
  {
    target: '.chat-input-box',
    title: 'Change it by chatting',
    text: 'Type "add a wallet for refunds" and every document updates together. You can also ask questions like "why PostgreSQL?"',
  },
  {
    target: '.artifacts-header-actions',
    title: 'Export or share',
    text: 'Download an editable Word file, a PDF or HTML, or share a read-only link with your guide or team.',
  },
  {
    target: '.sidebar-feedback-btn',
    title: 'Something off? Tell us',
    text: 'Send feedback from here. A voice note in any language is the easiest way to explain.',
  },
];

const PAD = 8; // space between the highlighted part and the spotlight edge

function visibleRect(selector) {
  if (!selector) return null;
  const el = document.querySelector(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.right < 0 || r.top > window.innerHeight || r.left > window.innerWidth) return null;
  return { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 };
}

// A full-screen polygon with a rectangular hole: the outer square goes clockwise, the
// hole counter-clockwise, so with the even-odd rule the hole stays clear.
function holePath(r) {
  if (!r) return 'none';
  const x1 = r.left, y1 = r.top, x2 = r.left + r.width, y2 = r.top + r.height;
  return `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x1}px ${y1}px, ${x1}px ${y2}px, ${x2}px ${y2}px, ${x2}px ${y1}px, ${x1}px ${y1}px)`;
}

// Put the card next to the spotlight: below if there is room, else above, else beside, else centred.
function cardPosition(rect, card) {
  const vw = window.innerWidth, vh = window.innerHeight, gap = 14;
  const w = Math.min(card.width || 340, vw - 24), h = card.height || 200;
  if (!rect) return { top: Math.max(12, (vh - h) / 2), left: Math.max(12, (vw - w) / 2) };
  const clampX = (x) => Math.min(Math.max(12, x), vw - w - 12);
  const clampY = (y) => Math.min(Math.max(12, y), vh - h - 12);
  if (rect.top + rect.height + gap + h < vh) return { top: rect.top + rect.height + gap, left: clampX(rect.left) };
  if (rect.top - gap - h > 0) return { top: rect.top - gap - h, left: clampX(rect.left) };
  if (rect.left + rect.width + gap + w < vw) return { top: clampY(rect.top), left: rect.left + rect.width + gap };
  if (rect.left - gap - w > 0) return { top: clampY(rect.top), left: rect.left - gap - w };
  return { top: Math.max(12, (vh - h) / 2), left: Math.max(12, (vw - w) / 2) };
}

export default function ProductTour({ steps = FIRST_TOUR, onClose, onAction, finishLabel = 'Done', onFinish }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState(null);
  const [pos, setPos] = useState({ top: -9999, left: -9999 });
  const cardRef = useRef(null);
  const nextRef = useRef(null);
  const step = steps[i];
  const last = i === steps.length - 1;

  // Each step's card mounts hidden (measuring), is measured, then placed and faded in.
  const measure = useCallback(() => {
    const r = visibleRect(step.target);
    setRect(r);
    const c = cardRef.current?.getBoundingClientRect() || {};
    setPos(cardPosition(r, c));
  }, [step]);

  useLayoutEffect(() => { measure(); }, [measure]);
  useEffect(() => {
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [measure]);
  useEffect(() => { nextRef.current?.focus(); }, [i]);

  const finish = useCallback(() => (onFinish ? onFinish() : onClose()), [onFinish, onClose]);
  const next = useCallback(() => (last ? finish() : setI((n) => n + 1)), [last, finish]);
  const back = useCallback(() => setI((n) => Math.max(0, n - 1)), []);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') back();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [next, back, onClose]);

  return (
    <div className="tour-layer" aria-live="polite">
      {/* Clicks on the dimmed page are swallowed, so the tour can't be lost by accident */}
      {/* The dim layer has a hole cut where the highlighted part is (clip-path, even-odd). */}
      <div className="tour-block" onClick={(e) => e.stopPropagation()} style={{ clipPath: holePath(rect) }} />
      <div className={`tour-spot ${rect ? '' : 'none'}`}
        style={rect ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height } : undefined} />
      <div ref={cardRef} key={i} className={`tour-card ${pos.top < -1000 ? 'measuring' : ''}`} role="dialog" aria-modal="true" aria-labelledby="tour-title"
        style={{ top: pos.top, left: pos.left }}>
        <div className="tour-count">{i + 1} of {steps.length}</div>
        <h3 id="tour-title">{step.title}</h3>
        <p>{step.text}</p>
        {step.action && onAction && (
          <button type="button" className="tour-action" onClick={() => { onAction(step.action.id); next(); }}>
            {step.action.label} →
          </button>
        )}
        <div className="tour-dots" aria-hidden="true">
          {steps.map((_, n) => <span key={n} className={n === i ? 'on' : ''} />)}
        </div>
        <div className="tour-actions">
          <button type="button" className="tour-skip" onClick={onClose}>{last ? 'Close' : 'Skip tour'}</button>
          <div>
            {i > 0 && <button type="button" className="tour-back" onClick={back}>Back</button>}
            <button type="button" ref={nextRef} className="tour-next" onClick={next}>{last ? finishLabel : 'Next'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
