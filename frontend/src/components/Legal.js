import { useEffect } from 'react';
import Logo from './Logo';
import ThemeToggle from './ThemeToggle';
import './Legal.css';

// Public Privacy Policy (/privacy) and Terms of Service (/terms).
// Written to match what the app really does; update both when data handling changes.
export const LEGAL_UPDATED = '11 December 2026';
export const CONTACT_EMAIL = 'ankitp2412@gmail.com';
const SITE = 'https://arcflow.codebread.fun';

const Mail = () => <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

function Privacy() {
  return (
    <>
      <h1>Privacy Policy</h1>
      <p className="legal-meta">Last updated: {LEGAL_UPDATED}</p>
      <p>
        ArchFlow (<a href={SITE}>{SITE.replace('https://', '')}</a>) turns a plain-language description of a
        software system into design documents: requirements (SRS), UML and data-flow diagrams, a database schema
        and an architecture. ArchFlow is run by Ankit Prajapati in India. This policy explains what we collect,
        why, who processes it, and the choices you have.
      </p>

      <h2>1. What we collect</h2>
      <h3>Account information</h3>
      <ul>
        <li><b>Email and password.</b> If you sign up with an email, we store your email address and a
          one-way hash of your password (bcrypt). We never store or see your actual password.</li>
        <li><b>Google sign-in.</b> If you continue with Google, we receive your name, email address, whether
          Google has verified that email, and your Google account ID. Nothing else (see section 4).</li>
        <li><b>Profile and settings:</b> your display name and preferences such as theme and layout.</li>
        <li><b>Guest sessions:</b> the name you type and a random guest ID.</li>
      </ul>
      <h3>What you create</h3>
      <ul>
        <li>Your system descriptions, chat messages, the documents and diagrams generated from them, earlier
          versions, workspace names and read-only share links you create.</li>
      </ul>
      <h3>Feedback and bug reports</h3>
      <ul>
        <li>When you send feedback: your message and, only if you add them, a voice note and a screenshot.</li>
        <li>With each report we attach technical details to help fix the problem: the page, the last few actions
          in the app, browser and device type, app version, and your IP address with an approximate location
          (country and city) looked up from it using ipapi.co.</li>
        <li>If something breaks, the app can send an automatic error report with the same technical details,
          without a message from you.</li>
      </ul>
      <h3>Usage and technical data</h3>
      <ul>
        <li>A count of AI requests per account, to apply the daily free limits.</li>
        <li>Your IP address, used briefly in server memory to limit abuse (for example, too many login
          attempts), and in our hosting provider's server logs.</li>
        <li>When an AI request fails, we save what was asked and the error, so we can fix it.</li>
      </ul>
      <p>We do <b>not</b> use advertising, analytics trackers or third-party tracking cookies, and we do not sell your data.</p>

      <h2>2. How we use it</h2>
      <ul>
        <li>To run ArchFlow: sign you in, generate and save your designs, and let you export and share them.</li>
        <li>To send emails you need: password-reset codes, email verification codes, replies to your
          reports, and a note when a bug you reported is fixed.</li>
        <li>To keep the service safe and fair: rate limits, daily usage limits and abuse prevention.</li>
        <li>To find and fix problems, and to improve ArchFlow based on feedback.</li>
      </ul>

      <h2>3. AI processing</h2>
      <p>
        To generate and update a design, your description and chat messages are sent to an AI model:
        <b> Google Gemini</b> (Gemini API), with <b>Groq</b> as a backup when Gemini is unavailable. These providers
        process the text under their own terms. Depending on the plan we use, Google may use content sent to the
        Gemini API to improve its products. <b>Please don't put passwords, personal data or confidential
        information in your descriptions.</b>
      </p>

      <h2>4. Google user data</h2>
      <p>
        "Continue with Google" asks only for the basic sign-in scopes (<code>openid</code>, <code>email</code>,
        <code>profile</code>). We use your Google name, email and account ID only to create and sign in to your
        ArchFlow account and to show your name in the app. We don't access your Gmail, Drive, contacts or any other
        Google data, we don't use Google data for advertising, and we don't sell it or share it except with the
        service providers needed to run ArchFlow (section 6). ArchFlow's use of information received from Google
        APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
        Google API Services User Data Policy</a>, including the Limited Use requirements.
      </p>

      <h2>5. Who can see your data</h2>
      <ul>
        <li><b>You.</b> Other users can't see your projects.</li>
        <li><b>People you share with.</b> Anyone with a share link you create can view that project read-only,
          until you turn the link off.</li>
        <li><b>The ArchFlow team</b> may open a project, report or account only to provide support, fix a
          problem (for example a failed generation) or prevent abuse. Each time an admin opens a project, it is logged.</li>
      </ul>

      <h2>6. Service providers</h2>
      <p>We use these providers to run ArchFlow. They process data on our behalf, only for that purpose:</p>
      <ul>
        <li><b>Neon</b>: database (data stored in the United States).</li>
        <li><b>Render</b>: runs the ArchFlow server.</li>
        <li><b>Netlify</b>: hosts the website.</li>
        <li><b>Brevo</b>: sends emails.</li>
        <li><b>Google</b>: Google sign-in and the Gemini AI model.</li>
        <li><b>Groq</b>: backup AI model.</li>
        <li><b>ipapi.co</b>: approximate location for feedback reports.</li>
      </ul>
      <p>Because these providers are outside India, your data may be processed in other countries, including the United States.</p>

      <h2>7. Storage in your browser</h2>
      <p>
        ArchFlow keeps your sign-in session (access and refresh tokens) and small preferences (theme, panel width,
        last workspace, whether you've seen the product tour) in your browser's local storage, and may set secure,
        HTTP-only sign-in cookies. These are needed for the app to work. There are no advertising or analytics cookies.
      </p>

      <h2>8. How long we keep it</h2>
      <ul>
        <li>Account data, projects and reports: until you delete them or delete your account.</li>
        <li>Server logs: for a short time, as kept by our hosting provider.</li>
      </ul>

      <h2>9. Your rights and choices</h2>
      <ul>
        <li><b>Access and correction:</b> see and edit your details in Settings.</li>
        <li><b>Export:</b> download your designs as Word, PDF or HTML at any time.</li>
        <li><b>Deletion:</b> delete projects one by one, or your whole account in Settings → Security → Delete
          account. This permanently removes your account, projects, workspaces, share links and feedback
          reports (including voice notes and screenshots).</li>
        <li><b>Questions or complaints:</b> email us at <Mail />. You can also ask us what data we hold about you,
          or to correct or erase it. Under India's Digital Personal Data Protection Act, 2023, and similar laws
          where you live, you may also have the right to complain to your data protection authority.</li>
      </ul>

      <h2>10. Security</h2>
      <p>
        We use HTTPS everywhere, hash passwords, check uploaded files by their content, limit login attempts,
        and keep admin access to a minimum. No online service is perfectly secure, so please use a strong password
        and tell us at <Mail /> if you notice anything wrong.
      </p>

      <h2>11. Children</h2>
      <p>
        ArchFlow is not meant for children under 13. If you are under 18, please use ArchFlow only with the
        consent of a parent or guardian. If you believe a child has given us personal data, contact us and we will delete it.
      </p>

      <h2>12. Changes</h2>
      <p>
        If we change this policy, we'll update the date at the top, and for important changes we'll tell you in
        the app or by email.
      </p>

      <h2>13. Contact and grievance officer</h2>
      <p>Ankit Prajapati, ArchFlow, India. Email: <Mail />. We aim to reply within 7 days.</p>
    </>
  );
}

function Terms() {
  return (
    <>
      <h1>Terms of Service</h1>
      <p className="legal-meta">Last updated: {LEGAL_UPDATED}</p>
      <p>
        These terms apply when you use ArchFlow at <a href={SITE}>{SITE.replace('https://', '')}</a>, run by Ankit
        Prajapati in India ("we", "us"). By creating an account or using ArchFlow, you agree to these terms and to
        our <a href="/privacy">Privacy Policy</a>. If you don't agree, please don't use ArchFlow.
      </p>

      <h2>1. The service</h2>
      <p>
        ArchFlow uses AI to generate software design documents from your descriptions. It is currently a free
        beta: features, limits (for example the number of projects and daily AI requests) and availability may
        change, and the service may sometimes be unavailable.
      </p>

      <h2>2. Your account</h2>
      <ul>
        <li>Give accurate information and keep your password safe. You're responsible for activity on your account.</li>
        <li>One person per account. Guest sessions are temporary and limited.</li>
        <li>You can delete your account at any time in Settings.</li>
      </ul>

      <h2>3. Acceptable use</h2>
      <p>Don't use ArchFlow to:</p>
      <ul>
        <li>break the law or anyone's rights, or upload content you don't have the right to use;</li>
        <li>submit other people's personal data, passwords or confidential information;</li>
        <li>attack, overload, scrape or try to get around the limits or security of the service, or access other
          users' data;</li>
        <li>create harmful, abusive or misleading content, or resell the service without our permission.</li>
      </ul>
      <p>We may suspend or close accounts that break these rules.</p>

      <h2>4. Your content</h2>
      <p>
        You own what you put into ArchFlow and the designs it generates for you, and you can use them however you
        like, including commercially. You give us permission to store and process your content only as needed to
        run ArchFlow for you (including sending it to our AI providers, as described in the Privacy Policy). When
        you create a share link, anyone with the link can view that project until you turn the link off.
      </p>

      <h2>5. AI-generated output</h2>
      <p>
        Designs are generated by AI and can be incomplete or wrong. They are a starting point, not professional
        advice. Review and check them before you rely on them, for example in a submission, a product or a contract.
        Similar descriptions can lead to similar output for other users.
      </p>

      <h2>6. Our rights</h2>
      <p>
        The ArchFlow software, name and logo belong to us. You may not copy or reuse them, except for sharing links
        to ArchFlow or talking about it.
      </p>

      <h2>7. Third-party services</h2>
      <p>
        ArchFlow relies on other services (such as Google, Groq, Neon, Render, Netlify and Brevo). Their own terms
        apply to them, and we aren't responsible for their outages or changes.
      </p>

      <h2>8. Disclaimer and limitation of liability</h2>
      <p>
        ArchFlow is provided "as is" and "as available", without warranties of any kind. To the extent the law
        allows, we are not liable for indirect or consequential losses, lost data, or lost profits, and our total
        liability for any claim about the service is limited to the amount you paid us for it in the previous
        12 months (zero during the free beta). Nothing in these terms limits rights you have under consumer
        protection law that can't be excluded.
      </p>

      <h2>9. Ending the service</h2>
      <p>
        You can stop using ArchFlow and delete your account at any time. We may suspend or end the service or an
        account, for example for misuse; if we shut ArchFlow down, we'll try to give notice so you can export your designs.
      </p>

      <h2>10. Changes to these terms</h2>
      <p>
        We may update these terms. We'll change the date at the top, and tell you in the app or by email about
        important changes. Using ArchFlow after a change means you accept the new terms.
      </p>

      <h2>11. Governing law</h2>
      <p>
        These terms are governed by the laws of India. Disputes will be handled by the courts of India, unless the
        law where you live gives you the right to bring them elsewhere.
      </p>

      <h2>12. Contact</h2>
      <p>Questions about these terms: <Mail /></p>
    </>
  );
}

export default function Legal({ page, onBack, colorMode, onToggleTheme }) {
  useEffect(() => {
    document.title = `${page === 'terms' ? 'Terms of Service' : 'Privacy Policy'} · ArchFlow`;
    window.scrollTo(0, 0);
    return () => { document.title = 'ArchFlow'; };
  }, [page]);

  return (
    <div className="legal-page">
      <header className="legal-top">
        <button type="button" className="legal-brand" onClick={onBack} aria-label="ArchFlow home">
          <Logo size={26} /> <span>ArchFlow</span>
        </button>
        <nav className="legal-nav" aria-label="Legal">
          <a href="/privacy" className={page === 'privacy' ? 'active' : ''}>Privacy</a>
          <a href="/terms" className={page === 'terms' ? 'active' : ''}>Terms</a>
          {onToggleTheme && <ThemeToggle colorMode={colorMode} onToggle={onToggleTheme} />}
        </nav>
      </header>
      <article className="legal-doc">{page === 'terms' ? <Terms /> : <Privacy />}</article>
      <footer className="legal-foot">© 2026 ArchFlow · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <Mail /></footer>
    </div>
  );
}
