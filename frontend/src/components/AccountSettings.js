import { useEffect, useState } from 'react';
import { API_BASE } from '../config';
import { apiFetch } from '../utils/api';
import Logo from './Logo';
import PasswordInput from './PasswordInput';

const ACCENTS = [
  { name: 'orange', color: '#ff5b24', label: 'Orange (default)' },
  { name: 'blue', color: '#2f81f7', label: 'Blue' },
  { name: 'green', color: '#2da44e', label: 'Green' },
  { name: 'purple', color: '#8b5cf6', label: 'Purple' },
  { name: 'pink', color: '#db2777', label: 'Pink' },
];

const TABS = [
  { value: 'srs', label: 'SRS document' },
  { value: 'architecture', label: 'Architecture' },
  { value: 'erd', label: 'ERD' },
  { value: 'class', label: 'Class diagram' },
  { value: 'sequence', label: 'Sequence diagram' },
  { value: 'flowchart', label: 'Flowchart' },
  { value: 'usecase', label: 'Use case diagram' },
  { value: 'activity', label: 'Activity diagram' },
  { value: 'dfd', label: 'DFD' },
  { value: 'sql', label: 'SQL schema' },
];

const SECTIONS = [
  { id: 'profile', label: 'Profile' },
  { id: 'security', label: 'Security' },
  { id: 'preferences', label: 'Preferences' },
];

async function send(path, method, body) {
  const res = await apiFetch(`${API_BASE}/api/account/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = Array.isArray(data.detail)
      ? data.detail.map((d) => d.msg?.replace(/^Value error, /, '')).join(' ')
      : data.detail;
    throw new Error(detail || 'Something went wrong. Please try again.');
  }
  return data;
}

function guestName(email) {
  if (!email || !email.endsWith('@archflow.guest')) return '';
  const parts = email.split('@')[0].split('_').slice(1, -1);
  return parts.join(' ') || 'Guest';
}

export default function AccountSettings({
  user, projects, colorMode, setColorMode, accent, setAccent, chatSide, setChatSide,
  defaultTab, setDefaultTab, onResetPanelWidth, onBack, onOpenProject, onVerifyEmail,
  onUserChange, onNewTokens, onToast,
}) {
  const [section, setSection] = useState('profile');
  const isGuest = user?.role === 'guest';

  return (
    <div className="settings-page">
      <header className="settings-topbar">
        <button className="settings-back" onClick={onBack}>← Back to workspace</button>
        <div className="settings-brand"><Logo size={24} showBackground={true} /><span>ArchFlow</span></div>
      </header>

      <div className="settings-body">
        <nav className="settings-nav" aria-label="Settings sections">
          <h1>Settings</h1>
          {SECTIONS.map((s) => (
            <button key={s.id} className={`settings-nav-btn ${section === s.id ? 'active' : ''}`}
              onClick={() => setSection(s.id)} aria-current={section === s.id ? 'page' : undefined}>
              {s.label}
            </button>
          ))}
        </nav>

        <main className="settings-main">
          {section === 'profile' && (
            <ProfileSection user={user} isGuest={isGuest} projects={projects}
              onOpenProject={onOpenProject} onVerifyEmail={onVerifyEmail}
              onUserChange={onUserChange} onToast={onToast} />
          )}
          {section === 'security' && (
            <SecuritySection isGuest={isGuest} onNewTokens={onNewTokens} onToast={onToast} />
          )}
          {section === 'preferences' && (
            <PreferencesSection colorMode={colorMode} setColorMode={setColorMode} accent={accent} setAccent={setAccent}
              chatSide={chatSide} setChatSide={setChatSide} defaultTab={defaultTab} setDefaultTab={setDefaultTab}
              onResetPanelWidth={() => { onResetPanelWidth(); onToast('Panel width reset', 'ok'); }} />
          )}
        </main>
      </div>
    </div>
  );
}

function ProfileSection({ user, isGuest, projects, onOpenProject, onVerifyEmail, onUserChange, onToast }) {
  const [name, setName] = useState(user?.display_name || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { setName(user?.display_name || ''); }, [user?.display_name]);

  const saveName = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const data = await send('profile', 'PATCH', { display_name: name });
      onUserChange({ display_name: data.display_name });
      onToast('Name saved', 'ok');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const shown = user?.display_name || guestName(user?.email) || user?.email || 'U';
  const sorted = [...(projects || [])].sort(
    (a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0));

  return (
    <>
      <section className="settings-card">
        <div className="profile-head">
          <div className="profile-avatar" aria-hidden="true">{shown[0]?.toUpperCase()}</div>
          <div>
            <div className="profile-name">{shown}</div>
            <div className="profile-sub">
              {isGuest ? 'Guest session' : user?.email}
              {user?.created_at && <> · Member since {new Date(user.created_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</>}
            </div>
          </div>
        </div>
      </section>

      <section className="settings-card">
        <h2>Display name</h2>
        <p className="settings-help">Shown in the sidebar instead of your email.</p>
        <form onSubmit={saveName} className="settings-row-form">
          <input className="auth-custom-input" value={name} maxLength={50} placeholder="Your name"
            onChange={(e) => setName(e.target.value)} disabled={saving} aria-label="Display name" />
          <button type="submit" className="settings-primary-btn" disabled={saving || name.trim() === (user?.display_name || '')}>
            {saving ? 'Saving...' : 'Save'}
          </button>
        </form>
        {error && <div className="auth-error-msg" role="alert">{error}</div>}
      </section>

      {!isGuest && (
        <section className="settings-card">
          <h2>Email</h2>
          <div className="settings-email-row">
            <span>{user?.email}</span>
            {user?.email_verified ? (
              <span className="badge badge-ok">✓ Verified</span>
            ) : (
              <>
                <span className="badge badge-warn">Not verified</span>
                <button className="settings-link-btn" onClick={onVerifyEmail}>Verify now</button>
              </>
            )}
          </div>
        </section>
      )}

      <section className="settings-card">
        <h2>Your projects</h2>
        {sorted.length === 0 ? (
          <p className="settings-help">No projects yet. Describe an app in the workspace to create one.</p>
        ) : (
          <ul className="settings-projects">
            {sorted.map((p) => (
              <li key={p.id}>
                <div>
                  <div className="settings-project-title">{p.title || 'Untitled'}</div>
                  <div className="settings-help">
                    Last edited {new Date(p.updated_at || p.created_at).toLocaleDateString()}
                  </div>
                </div>
                <button className="settings-link-btn" onClick={() => onOpenProject(p)}>Open →</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function SecuritySection({ isGuest, onNewTokens, onToast }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  if (isGuest) {
    return (
      <section className="settings-card">
        <h2>Security</h2>
        <p className="settings-help">Guest sessions don't have a password. Use “Upgrade Account” in the sidebar to create one.</p>
      </section>
    );
  }

  const changePassword = async (e) => {
    e.preventDefault();
    if (next.length < 8) { setError('The new password must be at least 8 characters'); return; }
    if (next !== confirm) { setError('The new passwords do not match'); return; }
    setError('');
    setSaving(true);
    try {
      const tokens = await send('change-password', 'POST', { current_password: current, new_password: next });
      onNewTokens(tokens);
      setCurrent(''); setNext(''); setConfirm('');
      onToast('Password changed. Other devices were signed out.', 'ok');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const signOutOthers = async () => {
    if (!window.confirm('Sign out of ArcFlow on every other device? You stay signed in here.')) return;
    setSigningOut(true);
    try {
      onNewTokens(await send('sign-out-others', 'POST'));
      onToast('Signed out of all other devices', 'ok');
    } catch (err) {
      onToast(err.message, 'err');
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <>
      <section className="settings-card">
        <h2>Change password</h2>
        <p className="settings-help">For your security, enter your current password first. Other devices will be signed out.</p>
        <form onSubmit={changePassword} className="settings-form" noValidate>
          <label className="auth-input-label" htmlFor="cp-current">Current password</label>
          <PasswordInput id="cp-current" className="auth-custom-input" value={current}
            onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" disabled={saving} />
          <label className="auth-input-label" htmlFor="cp-new">New password</label>
          <PasswordInput id="cp-new" className="auth-custom-input" placeholder="At least 8 characters" value={next}
            onChange={(e) => setNext(e.target.value)} autoComplete="new-password" disabled={saving} />
          <label className="auth-input-label" htmlFor="cp-confirm">Confirm new password</label>
          <PasswordInput id="cp-confirm" className="auth-custom-input" value={confirm}
            onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" disabled={saving} />
          {error && <div className="auth-error-msg" role="alert">{error}</div>}
          <button type="submit" className="settings-primary-btn" disabled={saving || !current || !next || !confirm}>
            {saving ? 'Saving...' : 'Change password'}
          </button>
        </form>
      </section>

      <section className="settings-card">
        <h2>Sign out of other devices</h2>
        <p className="settings-help">Used ArcFlow on a shared or lost device? This ends every session except this one.</p>
        <button className="settings-danger-btn" onClick={signOutOthers} disabled={signingOut}>
          {signingOut ? 'Signing out...' : 'Sign out all other devices'}
        </button>
      </section>
    </>
  );
}

function PreferencesSection({ colorMode, setColorMode, accent, setAccent, chatSide, setChatSide, defaultTab, setDefaultTab, onResetPanelWidth }) {
  return (
    <>
      <p className="settings-help settings-sync-note">Saved to your account, so they follow you to any device.</p>

      <section className="settings-card">
        <h2>Theme</h2>
        <div className="settings-segment" role="radiogroup" aria-label="Theme">
          {['dark', 'light'].map((m) => (
            <button key={m} role="radio" aria-checked={colorMode === m}
              className={colorMode === m ? 'active' : ''} onClick={() => setColorMode(m)}>
              {m === 'dark' ? 'Dark' : 'Light'}
            </button>
          ))}
        </div>
        <h3>Accent colour</h3>
        <div className="settings-swatches" role="radiogroup" aria-label="Accent colour">
          {ACCENTS.map((a) => (
            <button key={a.name} role="radio" aria-checked={accent === a.name} aria-label={a.label} title={a.label}
              className={`settings-swatch ${accent === a.name ? 'active' : ''}`} style={{ background: a.color }}
              onClick={() => setAccent(a.name)} />
          ))}
        </div>
      </section>

      <section className="settings-card">
        <h2>Layout</h2>
        <h3>Chat panel position</h3>
        <div className="settings-segment" role="radiogroup" aria-label="Chat panel position">
          {[['left', 'Chat on left'], ['right', 'Chat on right']].map(([v, label]) => (
            <button key={v} role="radio" aria-checked={chatSide === v}
              className={chatSide === v ? 'active' : ''} onClick={() => setChatSide(v)}>
              {label}
            </button>
          ))}
        </div>
        <h3>Panel width</h3>
        <button className="settings-secondary-btn" onClick={onResetPanelWidth}>Reset to default width</button>
      </section>

      <section className="settings-card">
        <h2>Default view</h2>
        <p className="settings-help">Which tab opens first after generating or opening a project. If a project doesn't have it, the SRS opens.</p>
        <select className="auth-custom-input settings-select" value={defaultTab}
          onChange={(e) => setDefaultTab(e.target.value)} aria-label="Default tab">
          {TABS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
      </section>
    </>
  );
}
