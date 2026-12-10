import { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE } from '../config';
import { apiFetch } from '../utils/api';

const STATUSES = [
  { id: '', label: 'All' },
  { id: 'new', label: 'New' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'fixed', label: 'Fixed' },
  { id: 'closed', label: 'Closed' },
];
const KIND_LABEL = { bug: '🐞 Bug', idea: '💡 Idea', question: '❓ Question', praise: '👍 Praise', error: '⚠️ Error' };
const SOURCE_LABEL = { user: 'User report', auto: 'Browser error (auto)', server: 'Server or AI error (auto)' };

async function call(path, method = 'GET', body) {
  const res = await apiFetch(`${API_BASE}/api/feedback/admin${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Request failed');
  return data;
}

// A voice note or screenshot: fetched with the admin's login, then shown from a
// temporary blob: URL (freed when the report is closed).
function Attachment({ a }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let objectUrl = '';
    let alive = true;
    apiFetch(`${API_BASE}/api/feedback/admin/attachments/${a.id}`)
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error())))
      .then((blob) => { objectUrl = URL.createObjectURL(blob); if (alive) setUrl(objectUrl); })
      .catch(() => alive && setFailed(true));
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [a.id]);
  const label = a.kind === 'voice'
    ? `🎙 Voice note${a.duration_sec ? ` · ${Math.floor(a.duration_sec / 60)}:${String(a.duration_sec % 60).padStart(2, '0')}` : ''}`
    : '📎 Screenshot';
  return (
    <div className="fb-attachment">
      <div className="fb-attachment-label">{label} <span>({Math.ceil(a.size / 1024)} KB)</span></div>
      {failed ? <span className="settings-help">Could not load the file.</span>
        : !url ? <span className="settings-help">Loading…</span>
        : a.kind === 'voice' ? <audio controls src={url} preload="metadata" />
        : <a href={url} target="_blank" rel="noopener noreferrer" title="Open full size"><img src={url} alt={`Screenshot sent with report`} /></a>}
    </div>
  );
}

function when(d) {
  return d ? new Date(typeof d === 'string' && !/[zZ]|[+-]\d\d:\d\d$/.test(d) ? `${d}Z` : d).toLocaleString() : '—';
}

// Admin inbox for user reports, automatic browser errors and server crashes.
export default function AdminFeedback({ onToast }) {
  // The parent recreates onToast on every render; a ref keeps `load` stable
  // (otherwise each toast would trigger a reload).
  const toast = useRef(onToast);
  toast.current = onToast;
  const [status, setStatus] = useState('new');
  const [kind, setKind] = useState('');
  const [source, setSource] = useState('');
  const [q, setQ] = useState('');
  const [data, setData] = useState({ items: [], total: 0, counts: {} });
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      if (kind) params.set('kind', kind);
      if (source) params.set('source', source);
      if (q.trim()) params.set('q', q.trim());
      setData(await call(`/reports?${params}`));
    } catch (err) {
      toast.current(err.message, 'err');
    } finally {
      setLoading(false);
    }
  }, [status, kind, source, q]);

  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0); // debounce typing in search
    return () => clearTimeout(t);
  }, [load, q]);

  const allCount = Object.values(data.counts || {}).reduce((a, b) => a + b, 0);

  return (
    <div className="admin-card fb-admin">
      <div className="fb-admin-filters">
        <div className="settings-segment" role="tablist" aria-label="Status">
          {STATUSES.map((s) => (
            <button key={s.id || 'all'} role="tab" aria-selected={status === s.id}
              className={status === s.id ? 'active' : ''} onClick={() => { setStatus(s.id); setSelectedId(null); }}>
              {s.label} <span className="fb-count">{s.id ? (data.counts?.[s.id] || 0) : allCount}</span>
            </button>
          ))}
        </div>
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type" className="settings-move-select">
          <option value="">All types</option>
          {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source" className="settings-move-select">
          <option value="">All sources</option>
          {Object.entries(SOURCE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <input className="auth-input fb-search" placeholder="Search messages and errors…" value={q}
          onChange={(e) => setQ(e.target.value)} aria-label="Search" />
      </div>

      <div className="fb-admin-body">
        <div className="fb-list" aria-busy={loading}>
          {data.items.length === 0 ? (
            <p className="settings-help" style={{ padding: 16 }}>{loading ? 'Loading…' : 'Nothing here. 🎉'}</p>
          ) : data.items.map((r) => (
            <button key={r.id} className={`fb-row ${selectedId === r.id ? 'active' : ''}`} onClick={() => setSelectedId(r.id)}>
              <div className="fb-row-top">
                <span>{KIND_LABEL[r.kind] || r.kind}</span>
                <span className={`badge status-${r.status}`}>{r.status.replace('_', ' ')}</span>
                {r.occurrences > 1 && <span className="badge badge-muted">×{r.occurrences}</span>}
                {r.rating && <span>{r.rating === 'up' ? '👍' : '👎'}</span>}
                <span className="fb-row-id">#{r.id}</span>
              </div>
              <div className="fb-row-summary">{r.has_voice && '🎙 '}{r.has_image && '📎 '}{r.summary || '(no message)'}</div>
              <div className="fb-row-meta">
                {r.user_email || 'anonymous'} · {r.page || '—'}{r.country ? ` · ${r.country}` : ''} · {when(r.last_seen_at)}
              </div>
            </button>
          ))}
        </div>
        <div className="fb-detail">
          {selectedId ? (
            <ReportDetail id={selectedId} onChanged={load} onToast={onToast} />
          ) : (
            <p className="settings-help" style={{ padding: 16 }}>Select a report to see all its details.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function ReportDetail({ id, onChanged, onToast }) {
  const toast = useRef(onToast);
  toast.current = onToast;
  const [r, setR] = useState(null);
  const [note, setNote] = useState('');
  const [reply, setReply] = useState('');
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await call(`/reports/${id}`);
      setR(d);
      setNote(d.admin_note || '');
    } catch (err) {
      toast.current(err.message, 'err');
    }
  }, [id]);
  useEffect(() => { setR(null); load(); }, [load]);

  const act = async (fn, okMsg) => {
    setBusy(true);
    try {
      const res = await fn();
      onToast(res?.emailed ? `${okMsg} — user emailed` : okMsg, 'ok');
      await load();
      onChanged();
    } catch (err) {
      onToast(err.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  if (!r) return <p className="settings-help" style={{ padding: 16 }}>Loading…</p>;

  const location = [r.city, r.country].filter(Boolean).join(', ');
  const rows = [
    ['Source', SOURCE_LABEL[r.source] || r.source],
    ['User', r.user ? `${r.user.email} (${r.user.role}, id ${r.user.id})` : 'Not signed in'],
    ['Contact', r.contact_email || 'none (can\'t be emailed)'],
    ['Reported', `${when(r.created_at)}${r.occurrences > 1 ? ` · last seen ${when(r.last_seen_at)} · ${r.occurrences} times` : ''}`],
    ['User\'s local time', r.client_time ? `${r.client_time} (${r.timezone || '?'})` : null],
    ['Page', r.page],
    ['Last action', r.action],
    ['IP / location', [r.ip, location].filter(Boolean).join(' · ') || null],
    ['Browser', r.user_agent],
    ['Screen / version', [r.screen, r.app_version && `v${r.app_version}`].filter(Boolean).join(' · ') || null],
  ].filter(([, v]) => v);

  return (
    <div className="fb-detail-inner">
      <div className="fb-detail-head">
        <h3>#{r.id} {KIND_LABEL[r.kind] || r.kind}</h3>
        <select value={r.status} disabled={busy} aria-label="Status" className="settings-move-select"
          onChange={(e) => {
            const status = e.target.value;
            if (status === 'fixed' && r.source === 'user' && r.contact_email
              && !window.confirm(`Mark as fixed and email ${r.contact_email} asking them to confirm?`)) return;
            act(() => call(`/reports/${r.id}`, 'PATCH', { status }), `Marked ${status.replace('_', ' ')}`);
          }}>
          {STATUSES.filter((s) => s.id).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </div>

      {r.message && <p className="report-message">{r.message}</p>}
      {r.attachments?.length > 0 && (
        <div className="fb-attachments">{r.attachments.map((a) => <Attachment key={a.id} a={a} />)}</div>
      )}
      {r.error_message && <div className="fb-error-box"><strong>Error:</strong> {r.error_message}</div>}

      <table className="fb-facts"><tbody>
        {rows.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}
      </tbody></table>

      {r.rating && (
        <div className={`fb-rating ${r.rating}`}>
          User rated the fix {r.rating === 'up' ? '👍' : '👎'}{r.rating_comment ? `: “${r.rating_comment}”` : ''}
        </div>
      )}

      {r.breadcrumbs?.length > 0 && (
        <details className="fb-section" open>
          <summary>Steps before the problem ({r.breadcrumbs.length})</summary>
          <ol className="fb-crumbs">
            {r.breadcrumbs.map((c, i) => (
              <li key={i}><span className="fb-crumb-time">{new Date(c.t).toLocaleTimeString()}</span> <b>{c.type}</b> {c.msg}</li>
            ))}
          </ol>
        </details>
      )}
      {r.error_details && (
        <details className="fb-section">
          <summary>Technical details</summary>
          <pre className="fb-pre">{r.error_details}</pre>
        </details>
      )}

      <div className="fb-section">
        <h4>Conversation</h4>
        {r.messages.length === 0 && <p className="settings-help">No replies yet.</p>}
        <div className="report-thread">
          {r.messages.map((m, i) => (
            <div key={i} className={`report-msg ${m.author}`}>
              <div className="report-msg-who">{m.author === 'admin' ? 'You (team)' : 'User'} · {when(m.created_at)}</div>
              <div className="report-msg-body">{m.body}</div>
            </div>
          ))}
        </div>
        {r.source === 'user' || r.contact_email ? (
          <form onSubmit={(e) => {
            e.preventDefault();
            if (!reply.trim()) return;
            act(() => call(`/reports/${r.id}/reply`, 'POST', { body: reply, notify }), 'Reply sent').then(() => setReply(''));
          }}>
            <textarea className="fb-textarea" rows={3} placeholder="Reply to the user…" value={reply}
              onChange={(e) => setReply(e.target.value)} disabled={busy} maxLength={5000} aria-label="Reply" />
            <div className="fb-reply-actions">
              <label className="fb-check"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Email the user</label>
              <button type="submit" className="settings-primary-btn" disabled={busy || !reply.trim()}>Send reply</button>
            </div>
          </form>
        ) : (
          <p className="settings-help">Automatic error: no one to reply to.</p>
        )}
      </div>

      <div className="fb-section">
        <h4>Internal note (only admins see this)</h4>
        <textarea className="fb-textarea" rows={2} value={note} onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. caused by the PDF export timeout, fixed in v0.2" disabled={busy} aria-label="Internal note" />
        <button className="settings-secondary-btn" disabled={busy || note === (r.admin_note || '')}
          onClick={() => act(() => call(`/reports/${r.id}`, 'PATCH', { admin_note: note }), 'Note saved')}>Save note</button>
      </div>
    </div>
  );
}
