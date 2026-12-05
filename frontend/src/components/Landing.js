import React from 'react';
import Logo from './Logo';
import SocialLinks from './SocialLinks';
import { DEVELOPER } from '../data/developer';

export default function Landing({ onGetStarted, onOpenDeck, brandName = "ArchFlow", colorMode, onToggleTheme }) {
  // Static content that can be easily edited later

  const features = [
    {
      title: "AI Architecture Design",
      description: "Generate modular software systems, components, and workflows from plain text descriptions."
    },
    {
      title: "Interactive UML Diagrams",
      description: "Explore ERD, Class, Sequence, Activity diagrams, and DFDs generated instantly via Mermaid.js."
    },
    {
      title: "SQL Schema Generator",
      description: "Instantly create database DDL schemas matching your architecture specifications."
    },
    {
      title: "SRS PDF Export",
      description: "Compile and download complete Software Requirements Specifications (SRS) with diagrams."
    }
  ];

  return (
    <div className="landing-minimal-container">
      {/* ── Navbar ── */}
      <header className="landing-minimal-header">
        <div className="landing-minimal-logo" onClick={() => onGetStarted('login')} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
          <Logo size={28} showBackground={true} />
          <span className="logo-brand">{brandName}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div className="mode-toggle">
            <button
              type="button"
              className={`mode-btn ${colorMode === 'dark' ? 'active' : ''}`}
              onClick={() => colorMode !== 'dark' && onToggleTheme()}
              title="Dark mode"
            >
              Dark
            </button>
            <button
              type="button"
              className={`mode-btn ${colorMode === 'light' ? 'active' : ''}`}
              onClick={() => colorMode !== 'light' && onToggleTheme()}
              title="Light mode"
            >
              Light
            </button>
          </div>
          <button type="button" className="landing-deck-link" onClick={() => onOpenDeck()}>
            Pitch deck
          </button>
          <button className="landing-minimal-signin" onClick={() => onGetStarted('login')}>
            Sign In
          </button>
        </div>
      </header>

      {/* ── Hero Section ── */}
      <main className="landing-minimal-hero">
        <h1 className="landing-minimal-title">
          Design software systems <span className="gradient-highlight">automatically</span>.
        </h1>
        <p className="landing-minimal-subtitle">
          ArchFlow uses AI to transform your software ideas into structured architecture designs, UML diagrams, database schemas, and complete engineering documentation.
        </p>

        <div className="landing-minimal-cta-group">
          <button className="landing-minimal-cta-btn" onClick={() => onGetStarted('register')}>
            Get Started Free
          </button>
          <button type="button" className="landing-secondary-cta" onClick={() => onOpenDeck()}>
            See the pitch deck →
          </button>
        </div>
      </main>

      {/* ── Features Section (Minimal list) ── */}
      <section className="landing-minimal-features">
        <div className="landing-minimal-grid">
          {features.map((feature, i) => (
            <div className="minimal-feature-col" key={i}>
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Team Members Section (For college project showcase) ── */}
      <section className="landing-minimal-team">
        <h2 className="team-section-title">Developer</h2>
        <div className="landing-minimal-team-grid">
          <div className="team-member-col">
            <span className="member-name">{DEVELOPER.name}</span>
            {DEVELOPER.role && <span className="member-role">{DEVELOPER.role}</span>}
            <SocialLinks className="landing-socials" />
            <button type="button" className="landing-about-link" onClick={() => onOpenDeck('developer')}>
              About the developer →
            </button>
          </div>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="landing-minimal-footer">
        <p>© 2026 {brandName}. Built for System Design & Engineering.</p>
        <div className="landing-footer-links">
          <button type="button" onClick={() => onOpenDeck()}>Pitch deck</button>
          <button type="button" onClick={() => onOpenDeck('developer')}>Contact the developer</button>
          <SocialLinks className="landing-socials small" />
        </div>
      </footer>
    </div>
  );
}
