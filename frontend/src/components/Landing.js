import React from 'react';
import Logo from './Logo';
import ThemeToggle from './ThemeToggle';
import { SOCIALS } from './SocialLinks';
import { DEVELOPER } from '../data/developer';
import './Landing.css';

// What one description produces, with the standard each output follows.
const OUTPUTS = [
  ['SRS document', 'ISO/IEC/IEEE 29148, IEEE 830 or Agile stories'],
  ['UML diagrams', 'Class, use case, sequence and activity (UML 2.5)'],
  ['Data-flow diagrams', 'Levels 0, 1 and 2 (Gane–Sarson)'],
  ['Database', "ER diagram (Crow's-foot) and SQL schema"],
  ['Architecture', 'High-level design with capacity estimates'],
  ['Export', 'Editable Word, PDF and HTML, or a share link'],
];

const STEPS = [
  ['Describe', 'Write one or two sentences about the system you want to build.'],
  ['Refine', 'Ask questions or request changes in chat. Every document updates together.'],
  ['Export', 'Download an editable Word file, a PDF or HTML, or share a read-only link.'],
];

// Answers describe what ArchFlow really does today.
const FAQ = [
  ['Is it free?', 'Yes, during the beta: 15 AI designs or edits and 80 chat messages per day, with Word, PDF and HTML export and share links.'],
  ['Do I need an account?', 'You can try it as a guest. A free account keeps your projects and lets you reset your password.'],
  ['How accurate is it?', "Every document comes from one design model, so names and entities stay consistent. AI can still make mistakes, so review the design like a teammate's work."],
  ['Is my project private?', 'Yes. Only you can see your projects unless you create a read-only share link. Descriptions are sent to Google Gemini (Groq as a backup) to generate the design, so leave out passwords and personal data.'],
];

const Check = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);

export default function Landing({ onGetStarted, onOpenDeck, onFeedback, brandName = 'ArchFlow', colorMode, onToggleTheme }) {
  const start = () => onGetStarted('register');
  const feedback = (kind) => onFeedback && onFeedback(kind);
  const d = DEVELOPER;
  const socials = SOCIALS.filter(([k]) => d.links[k]);

  return (
    <div className="lp">
      <header className="lp-top">
        <button type="button" className="lp-brand" onClick={() => window.scrollTo({ top: 0 })} aria-label={`${brandName} home`}>
          <Logo size={28} /> <span>{brandName}</span>
        </button>
        <nav className="lp-links" aria-label="Main">
          <a href="#how">How it works</a>
          <a href="#faq">FAQ</a>
          <button type="button" onClick={() => onOpenDeck()}>Pitch deck</button>
        </nav>
        <div className="lp-actions">
          <ThemeToggle colorMode={colorMode} onToggle={onToggleTheme} />
          <button type="button" className="lp-btn ghost" onClick={() => onGetStarted('login')}>Sign in</button>
          <button type="button" className="lp-btn primary" onClick={start}>Start free</button>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <h1>Describe your system. <span className="lp-grad">Get the complete design.</span></h1>
          <p>ArchFlow turns one plain-language idea into an SRS, UML and data-flow diagrams, a database and the architecture, all consistent with each other.</p>
          <div className="lp-cta">
            <button type="button" className="lp-btn primary lg" onClick={start}>Start designing, free →</button>
            <button type="button" className="lp-btn ghost lg" onClick={() => onGetStarted('guest')}>Try as guest</button>
          </div>
        </section>

        <section className="lp-card" aria-label="What ArchFlow produces">
          <div className="lp-card-left">
            <div className="lp-label">You write</div>
            <div className="lp-prompt">
              A college library system where students borrow books, librarians manage fines, and reminders go out by email.
            </div>
            <div className="lp-note">One or two sentences is enough. You choose which documents to generate and which SRS standard to follow.</div>
          </div>
          <div className="lp-card-right">
            <div className="lp-label">You get</div>
            <ul className="lp-outputs">
              {OUTPUTS.map(([title, sub]) => (
                <li key={title}>
                  <span className="lp-ic"><Check /></span>
                  <span><b>{title}</b><small>{sub}</small></span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="how" className="lp-section">
          <h2>How it works</h2>
          <ol className="lp-steps">
            {STEPS.map(([title, text], i) => (
              <li key={title}><span className="lp-num">{i + 1}</span><b>{title}</b><p>{text}</p></li>
            ))}
          </ol>
        </section>

        <section id="faq" className="lp-section">
          <h2>Questions</h2>
          <div className="lp-faq">
            {FAQ.map(([q, a]) => (
              <details key={q}><summary>{q}</summary><p>{a}</p></details>
            ))}
          </div>
          <p className="lp-ask">Something else? <button type="button" onClick={() => feedback('idea')}>Ask us</button></p>
        </section>
      </main>

      <footer className="lp-foot">
        <span>© 2026 {brandName} · Built by {d.name}</span>
        <nav aria-label="Footer">
          <button type="button" onClick={() => onOpenDeck()}>Pitch deck</button>
          <button type="button" onClick={() => onOpenDeck('developer')}>Contact</button>
          <button type="button" onClick={() => feedback('bug')}>Report a problem</button>
          {d.email && <a href={`mailto:${d.email}`}>Email</a>}
          {socials.map(([k, label]) => (
            <a key={k} href={d.links[k]} target="_blank" rel="noopener noreferrer me">{label}</a>
          ))}
        </nav>
      </footer>
    </div>
  );
}
