import { useEffect, useState } from 'react';
import { API_BASE } from '../config';
import { apiFetch } from '../utils/api';
import Logo from './Logo';
import PasswordInput from './PasswordInput';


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
  { id: 'workspaces', label: 'Workspaces' },
  { id: 'security', label: 'Security' },
  { id: 'reports', label: 'My reports' },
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
  user, chatSide, setChatSide, docNav, setDocNav,
  defaultTab, setDefaultTab, onResetPanelWidth, onBack, onOpenProject, onVerifyEmail,
  onUserChange, onNewTokens, onToast, workspaces = [], initialSection = 'profile', onWorkspacesChanged,
  onOpenFeedback, onReportsSeen, onAccountDeleted,
}) {
  const [section, setSection] = useState(initialSection);
  useEffect(() => { setSection(initialSection); }, [initialSection]);
  const isGuest = user?.role === 'guest';

  return (
    <div className="settings-page">
      <header className="settings-topbar">
        <button className="settings-back" onClick={onBack}>← Back to workspace</button>
        <div className="settings-brand"><Logo size={24} /><span>ArchFlow</span></div>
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
            <ProfileSection user={user} isGuest={isGuest} workspaces={workspaces}
              onOpenProject={onOpenProject} onVerifyEmail={onVerifyEmail}
              onUserChange={onUserChange} onToast={onToast} onWorkspacesChanged={onWorkspacesChanged} />
          )}
          {section === 'workspaces' && (
            <WorkspacesSection workspaces={workspaces} isGuest={isGuest}
              onChanged={onWorkspacesChanged} onToast={onToast} />
          )}
          {section === 'reports' && (
            <MyReportsSection onOpenFeedback={onOpenFeedback} onSeen={onReportsSeen} onToast={onToast} />
          )}
          {section === 'security' && (
            <>
              <SecuritySection isGuest={isGuest} onNewTokens={onNewTokens} onToast={onToast} />
              {!isGuest && user?.role !== 'admin' && <DeleteAccountCard email={user?.email} onDeleted={onAccountDeleted} />}
            </>
          )}
          {section === 'preferences' && (
            <PreferencesSection
              chatSide={chatSide} setChatSide={setChatSide} docNav={docNav} setDocNav={setDocNav} defaultTab={defaultTab} setDefaultTab={setDefaultTab}
              onResetPanelWidth={() => { onResetPanelWidth(); onToast('Panel width reset', 'ok'); }} />
          )}
        </main>
      </div>
    </div>
  );
}

function ProfileSection({ user, isGuest, workspaces, onOpenProject, onVerifyEmail, onUserChange, onToast, onWorkspacesChanged }) {
  const [name, setName] = useState(user?.display_name || '');
  // Every project in every workspace (the sidebar shows one workspace at a time).
  const [projects, setProjects] = useState(null);

  useEffect(() => {
    apiFetch(`${API_BASE}/api/projects/`)
      .then((res) => (res.ok ? res.json() : []))
      .then(setProjects)
      .catch(() => setProjects([]));
  }, []);

  const moveProject = async (project, workspaceId) => {
    try {
      const res = await apiFetch(`${API_BASE}/api/workspaces/${workspaceId}/projects/${project.id}`, { method: 'PUT' });
      if (!res.ok) throw new Error('Could not move the project');
      const ws = workspaces.find((w) => w.id === workspaceId);
      onToast(`Moved “${project.title || 'Untitled'}” to ${ws?.name || 'workspace'}`, 'ok');
      setProjects((list) => list.map((p) => (p.id === project.id ? { ...p, workspace_id: workspaceId } : p)));
      onWorkspacesChanged();
    } catch (err) {
      onToast(err.message, 'err');
    }
  };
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
        {workspaces.length > 1 && <p className="settings-help">All workspaces. Use the menu to move a project to another workspace.</p>}
        {projects === null ? (
          <p className="settings-help">Loading…</p>
        ) : sorted.length === 0 ? (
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
                <div className="settings-project-actions">
                  {workspaces.length > 1 && (
                    <select className="settings-move-select" value={p.workspace_id || ''} aria-label={`Workspace of ${p.title || 'Untitled'}`}
                      onChange={(e) => moveProject(p, Number(e.target.value))}>
                      {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                    </select>
                  )}
                  <button className="settings-link-btn" onClick={() => onOpenProject(p)}>Open →</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

// Right to erasure: the user can delete their account and all its data themselves.
function DeleteAccountCard({ email, onDeleted }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const matches = typed.trim().toLowerCase() === (email || '').toLowerCase();

  const remove = async (e) => {
    e.preventDefault();
    if (!matches) { setError('Type your account email exactly to confirm.'); return; }
    setBusy(true);
    setError('');
    try {
      await send('delete', 'POST', { confirm_email: typed });
      onDeleted();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <section className="settings-card settings-danger-card">
      <h2>Delete account</h2>
      <p className="settings-help">
        Permanently deletes your account and everything in it: all projects and their documents, chat,
        versions and share links, your workspaces, and your feedback reports with voice notes and screenshots.
        This can't be undone. Export anything you want to keep first.
      </p>
      {!open ? (
        <button className="settings-danger-btn" onClick={() => setOpen(true)}>Delete my account…</button>
      ) : (
        <form onSubmit={remove} className="settings-form" noValidate>
          <label className="auth-input-label" htmlFor="del-email">Type <b>{email}</b> to confirm</label>
          <input id="del-email" className="auth-custom-input" value={typed} autoComplete="off" spellCheck={false}
            onChange={(e) => { setTyped(e.target.value); setError(''); }} disabled={busy} />
          {error && <div className="auth-error-msg" role="alert">{error}</div>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="submit" className="settings-danger-btn settings-danger-solid" disabled={busy}>
              {busy ? 'Deleting…' : 'Permanently delete my account'}
            </button>
            <button type="button" className="settings-secondary-btn" onClick={() => { setOpen(false); setTyped(''); setError(''); }} disabled={busy}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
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

function PreferencesSection({ chatSide, setChatSide, docNav, setDocNav, defaultTab, setDefaultTab, onResetPanelWidth }) {
  return (
    <>
      <p className="settings-help settings-sync-note">These apply only to your account and follow you to any device. Dark/light mode is the toggle at the top of the app.</p>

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
        <h3>Document list</h3>
        <div className="settings-segment" role="radiogroup" aria-label="Document list">
          {[['tabs', 'Tabs on top'], ['side', 'List at the side']].map(([v, label]) => (
            <button key={v} role="radio" aria-checked={docNav === v}
              className={docNav === v ? 'active' : ''} onClick={() => setDocNav(v)}>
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

function WorkspacesSection({ workspaces, isGuest, onChanged, onToast }) {
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [newName, setNewName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const call = async (path, method, body) => {
    const res = await apiFetch(`${API_BASE}/api/workspaces${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(Array.isArray(data.detail)
        ? data.detail.map((d) => d.msg?.replace(/^Value error, /, '')).join(' ')
        : data.detail || 'Something went wrong. Please try again.');
    }
    return data;
  };

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try { await fn(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const saveRename = (w) => run(async () => {
    await call(`/${w.id}`, 'PATCH', { name: editName });
    setEditingId(null);
    onToast('Workspace renamed', 'ok');
    onChanged();
  });

  const remove = (w) => {
    const msg = w.project_count
      ? `Delete “${w.name}”? Its ${w.project_count} project(s) will move to your default workspace. No project is deleted.`
      : `Delete the empty workspace “${w.name}”?`;
    if (!window.confirm(msg)) return;
    run(async () => {
      await call(`/${w.id}`, 'DELETE');
      onToast(`Workspace “${w.name}” deleted`, 'ok');
      onChanged();
    });
  };

  const create = (e) => {
    e.preventDefault();
    run(async () => {
      const ws = await call('', 'POST', { name: newName });
      setNewName('');
      onToast(`Workspace “${ws.name}” created`, 'ok');
      onChanged();
    });
  };

  return (
    <>
      <section className="settings-card">
        <h2>Workspaces</h2>
        <p className="settings-help">Group your projects, for example “College”, “Freelance” and “Personal”. Switch between them from the top of the sidebar.</p>
        <ul className="settings-projects">
          {workspaces.map((w) => (
            <li key={w.id}>
              {editingId === w.id ? (
                <form className="settings-row-form ws-rename" onSubmit={(e) => { e.preventDefault(); saveRename(w); }}>
                  <input className="auth-custom-input" value={editName} maxLength={50} autoFocus
                    onChange={(e) => setEditName(e.target.value)} disabled={busy} aria-label="Workspace name" />
                  <button type="submit" className="settings-primary-btn" disabled={busy}>Save</button>
                  <button type="button" className="settings-secondary-btn" onClick={() => setEditingId(null)}>Cancel</button>
                </form>
              ) : (
                <>
                  <div>
                    <div className="settings-project-title">
                      {w.name} {w.is_default && <span className="badge badge-muted">Default</span>}
                    </div>
                    <div className="settings-help">{w.project_count} project{w.project_count === 1 ? '' : 's'}</div>
                  </div>
                  <div className="settings-project-actions">
                    <button className="settings-link-btn" onClick={() => { setEditingId(w.id); setEditName(w.name); setError(''); }}>Rename</button>
                    {!w.is_default && (
                      <button className="settings-link-btn danger" onClick={() => remove(w)} disabled={busy}>Delete</button>
                    )}
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
        {error && <div className="auth-error-msg" role="alert">{error}</div>}
      </section>

      <section className="settings-card">
        <h2>New workspace</h2>
        {isGuest ? (
          <p className="settings-help">Create a free account to add more workspaces.</p>
        ) : (
          <form className="settings-row-form" onSubmit={create}>
            <input className="auth-custom-input" value={newName} maxLength={50} placeholder="e.g. College"
              onChange={(e) => setNewName(e.target.value)} disabled={busy} aria-label="New workspace name" />
            <button type="submit" className="settings-primary-btn" disabled={busy || !newName.trim()}>Create</button>
          </form>
        )}
      </section>
    </>
  );
}

// The server stores UTC without a "Z"; add it so the browser shows local time.
function utc(d) {
  return new Date(typeof d === 'string' && !/[zZ]|[+-]\d\d:\d\d$/.test(d) ? `${d}Z` : d);
}

const STATUS_LABEL = { new: 'Received', in_progress: 'In progress', fixed: 'Fixed', closed: 'Closed' };
const KIND_LABEL = { bug: '🐞 Bug', idea: '💡 Idea', question: '❓ Question', praise: '👍 Praise', error: '⚠️ Error' };

function MyReportsSection({ onOpenFeedback, onSeen, onToast }) {
  const [reports, setReports] = useState(null);

  const load = async () => {
    try {
      const res = await apiFetch(`${API_BASE}/api/feedback/mine`);
      setReports(res.ok ? await res.json() : []);
      if (res.ok && onSeen) onSeen(); // opening the list marks replies as read
    } catch {
      setReports([]);
    }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <section className="settings-card">
        <div className="reports-head">
          <div>
            <h2>My reports</h2>
            <p className="settings-help">Problems and ideas you sent. We reply here and by email, and tell you when something is fixed.</p>
          </div>
          <button className="settings-primary-btn" onClick={onOpenFeedback}>Send feedback</button>
        </div>
      </section>
      {reports === null ? (
        <p className="settings-help">Loading…</p>
      ) : reports.length === 0 ? (
        <section className="settings-card"><p className="settings-help">You haven't sent any reports yet.</p></section>
      ) : (
        reports.map((r) => <ReportCard key={r.id} report={r} onChanged={load} onToast={onToast} />)
      )}
    </>
  );
}

function ReportCard({ report, onChanged, onToast }) {
  const [reply, setReply] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const fixed = report.status === 'fixed' || report.status === 'closed';

  const post = async (path, body, okMsg) => {
    setBusy(true);
    try {
      const res = await apiFetch(`${API_BASE}/api/feedback/${report.id}/${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || 'Something went wrong');
      onToast(okMsg, 'ok');
      setReply('');
      setComment('');
      onChanged();
    } catch (err) {
      onToast(err.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`settings-card report-card ${report.has_unread_reply ? 'unread' : ''}`}>
      <div className="report-meta">
        <span>{KIND_LABEL[report.kind] || report.kind}</span>
        <span className={`badge status-${report.status}`}>{STATUS_LABEL[report.status] || report.status}</span>
        <span className="settings-help">#{report.id} · {utc(report.created_at).toLocaleDateString()}</span>
        {report.has_unread_reply && <span className="badge badge-new">New</span>}
      </div>
      <p className="report-message">{report.message}</p>

      {report.messages.length > 0 && (
        <div className="report-thread">
          {report.messages.map((m, i) => (
            <div key={i} className={`report-msg ${m.author}`}>
              <div className="report-msg-who">{m.author === 'admin' ? 'ArcFlow team' : 'You'} · {utc(m.created_at).toLocaleString()}</div>
              <div className="report-msg-body">{m.body}</div>
            </div>
          ))}
        </div>
      )}

      {fixed && (
        <div className="report-rate">
          {report.rating ? (
            <span className="settings-help">You rated this fix {report.rating === 'up' ? '👍' : '👎'}. Thank you!</span>
          ) : (
            <>
              <div className="report-rate-q">Is it fixed for you?</div>
              <input className="auth-custom-input" placeholder="Optional comment" value={comment} maxLength={2000}
                onChange={(e) => setComment(e.target.value)} disabled={busy} aria-label="Comment on the fix" />
              <div className="report-rate-btns">
                <button className="settings-secondary-btn" disabled={busy}
                  onClick={() => post('rate', { rating: 'up', comment }, 'Thanks for the feedback!')}>👍 Yes, it works</button>
                <button className="settings-secondary-btn" disabled={busy}
                  onClick={() => post('rate', { rating: 'down', comment }, "Thanks, we'll look again")}>👎 Still broken</button>
              </div>
            </>
          )}
        </div>
      )}

      <form className="settings-row-form report-reply" onSubmit={(e) => { e.preventDefault(); if (reply.trim()) post('reply', { body: reply }, 'Reply sent'); }}>
        <input className="auth-custom-input" placeholder="Add a reply…" value={reply} maxLength={5000}
          onChange={(e) => setReply(e.target.value)} disabled={busy} aria-label="Reply" />
        <button type="submit" className="settings-secondary-btn" disabled={busy || !reply.trim()}>Reply</button>
      </form>
    </section>
  );
}
