import { useEffect, useState } from 'react';
import { API_BASE } from '../config';
import { apiFetch } from '../utils/api';
import SRSView from './SRSView';
import DiagramView from './DiagramView';
import SQLView from './SQLView';

// Friendly names for the generated documents; anything else uses its key.
const NAMES = {
  srs: 'SRS', erd_mermaid: 'ERD', class_diagram_mermaid: 'Class', use_case_mermaid: 'Use case',
  sequence_diagram_mermaid: 'Sequence', activity_diagram_mermaid: 'Activity', flowchart_mermaid: 'Flowchart',
  dfd_mermaid: 'DFD', dfd_level0_mermaid: 'DFD 0', dfd_level1_mermaid: 'DFD 1', dfd_level2_mermaid: 'DFD 2',
  sql_schema: 'SQL', design_model: 'Design model (JSON)',
};
const label = (k) => NAMES[k] || k.replace(/_mermaid$/, '').replace(/_/g, ' ');

// Read-only view of a user's project for the admin: what they asked, the chat,
// and every generated document, to investigate a failed or wrong design.
export default function AdminProjectView({ projectId, onClose }) {
  const [p, setP] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('srs');

  useEffect(() => {
    apiFetch(`${API_BASE}/api/admin/projects/${projectId}`)
      .then((res) => res.json().then((d) => (res.ok ? d.data : Promise.reject(new Error(d.detail || 'Could not open the project')))))
      .then((d) => {
        setP(d);
        const keys = Object.keys(d.artifacts || {});
        if (!keys.includes('srs') && keys.length) setTab(keys[0]);
      })
      .catch((e) => setError(e.message));
  }, [projectId]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const arts = p?.artifacts || {};
  const keys = Object.keys(arts).filter((k) => arts[k] !== null && arts[k] !== '' && k !== 'design_model');
  if (arts.design_model) keys.push('design_model');
  const value = arts[tab];

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-box admin-project-view" role="dialog" aria-modal="true" aria-labelledby="apv-title">
        <div className="modal-header">
          <h3 id="apv-title">{p ? `#${p.id} ${p.title || 'Untitled'}` : 'Project'} <span className="apv-ro">read-only</span></h3>
          <button className="modal-close" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {error ? <p className="auth-error-msg">{error}</p> : !p ? <p className="settings-help">Loading…</p> : (
          <div className="apv-body">
            <div className="apv-meta">
              <span><b>Owner:</b> {p.owner_email || 'unknown'} (user #{p.user_id})</span>
              <span><b>Created:</b> {p.created_at ? new Date(p.created_at).toLocaleString() : '—'}</span>
              <span><b>Updated:</b> {p.updated_at ? new Date(p.updated_at).toLocaleString() : '—'}</span>
            </div>
            <div className="apv-asked"><b>What the user asked</b><p>{p.description || '(no description)'}</p></div>
            {p.chat?.length > 0 && (
              <details className="fb-section">
                <summary>Chat ({p.chat.length} messages)</summary>
                <ol className="apv-chat">
                  {p.chat.map((m, i) => (
                    <li key={i} className={m.role}><b>{m.role === 'user' ? 'User' : 'ArchFlow'}{m.intent ? ` · ${m.intent}` : ''}:</b> {m.content}</li>
                  ))}
                </ol>
              </details>
            )}
            {keys.length === 0 ? <p className="settings-help">This project has no generated documents.</p> : (
              <>
                <div className="tab-bar apv-tabs" role="tablist">
                  {keys.map((k) => (
                    <button key={k} role="tab" aria-selected={tab === k} className={`tab-btn ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{label(k)}</button>
                  ))}
                </div>
                <div className="apv-doc">
                  {tab === 'srs' ? <SRSView srs={value} />
                    : tab === 'sql_schema' ? <SQLView sql={value} />
                    : tab.endsWith('_mermaid') && typeof value === 'string' ? <DiagramView code={value} title={label(tab)} />
                    : <pre className="fb-pre">{typeof value === 'string' ? value : JSON.stringify(value, null, 2)}</pre>}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
