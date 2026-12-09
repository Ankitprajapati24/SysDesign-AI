import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import './ProductTour.css';

// First-run product tour ("onboarding walkthrough" / "coach marks").
// Each step highlights one part of the app with a spotlight and explains it.
// Steps whose part is not on screen (e.g. a hidden panel on phones) are shown
// as a centred card instead, so the tour never points at nothing.
export const TOUR_STEPS = [
  {
    target: null,
    title: 'Welcome to ArchFlow 👋',
    text: 'Describe a software system in plain words and ArchFlow designs it: requirements (SRS), UML and data-flow diagrams, the database and the architecture. This quick tour shows where everything is.',
    theme: true,
  },
  {
    target: '.chat-input-box',
    title: 'Describe your system',
    text: 'Write one or two sentences about what you want to build, e.g. "A college library where students borrow books and get email reminders". Press Enter to generate.',
  },
  {
    target: '.gen-options',
    title: 'Choose what to generate',
    text: 'Pick the documents and diagrams you need, the DFD levels (0, 1, 2) and the SRS standard (IEEE 29148, IEEE 830 or Agile stories).',
  },
  {
    target: '.artifacts-panel',
    title: 'Your design appears here',
    text: 'The SRS, diagrams, SQL schema and architecture open here as tabs. Everything comes from one design, so names match across documents.',
  },
  {
    target: '.messages',
    title: 'Refine it in chat',
    text: 'After generating, keep chatting: "add a wallet for refunds" updates every document together, and "why did you choose PostgreSQL?" gets an answer.',
  },
  {
    target: '.artifacts-header-actions',
    title: 'Export and share',
    text: 'Download an editable Word file, a PDF or HTML, or share a read-only link with your guide or team.',
  },
  {
    target: '.ws-switcher',
    title: 'Projects and workspaces',
    text: 'Your projects are listed in the sidebar. Use workspaces to keep separate groups of projects, like college and personal.',
  },
  {
    target: '.sidebar-feedback-btn',
    title: 'Tell us what you think',
    text: 'Stuck, found a bug or have an idea? Send feedback here. A voice note in any language is often the easiest way to explain.',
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

export default function ProductTour({ steps = TOUR_STEPS, colorMode, onSetTheme, onClose }) {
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

  const next = useCallback(() => (last ? onClose() : setI((n) => n + 1)), [last, onClose]);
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
      <div className="tour-block" onClick={(e) => e.stopPropagation()} />
      <div className={`tour-spot ${rect ? '' : 'none'}`}
        style={rect ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height } : undefined} />
      <div ref={cardRef} key={i} className={`tour-card ${pos.top < -1000 ? 'measuring' : ''}`} role="dialog" aria-modal="true" aria-labelledby="tour-title"
        style={{ top: pos.top, left: pos.left }}>
        <div className="tour-count">Step {i + 1} of {steps.length}</div>
        <h3 id="tour-title">{step.title}</h3>
        <p>{step.text}</p>
        {step.theme && (
          <div className="tour-theme">
            <span>{colorMode === 'dark' ? 'Prefer a light screen?' : 'Prefer a dark screen?'}</span>
            <button type="button" onClick={() => onSetTheme(colorMode === 'dark' ? 'light' : 'dark')}>
              Switch to {colorMode === 'dark' ? 'light' : 'dark'} mode
            </button>
          </div>
        )}
        <div className="tour-dots" aria-hidden="true">
          {steps.map((_, n) => <span key={n} className={n === i ? 'on' : ''} />)}
        </div>
        <div className="tour-actions">
          <button type="button" className="tour-skip" onClick={onClose}>{last ? 'Close' : 'Skip tour'}</button>
          <div>
            {i > 0 && <button type="button" className="tour-back" onClick={back}>Back</button>}
            <button type="button" ref={nextRef} className="tour-next" onClick={next}>{last ? 'Start designing' : 'Next'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
