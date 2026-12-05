import { useEffect, useRef, useState } from 'react';

// Dropdown at the top of the sidebar: shows the current workspace, switches
// between workspaces, and creates a new one.
export default function WorkspaceSwitcher({ workspaces, currentId, isGuest, onSwitch, onCreate, onManage }) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const boxRef = useRef(null);

  const current = workspaces.find((w) => w.id === currentId);

  // Close when clicking outside or pressing Escape.
  useEffect(() => {
    if (!open) return undefined;
    const shut = () => { setOpen(false); setCreating(false); setName(''); setError(''); };
    const onDown = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) shut(); };
    const onKey = (e) => { if (e.key === 'Escape') shut(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const close = () => { setOpen(false); setCreating(false); setName(''); setError(''); };

  const create = async (e) => {
    e.preventDefault();
    if (!name.trim()) { setError('Please enter a name'); return; }
    setSaving(true);
    setError('');
    try {
      await onCreate(name.trim());
      close();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (!current) return null;

  return (
    <div className="ws-switcher" ref={boxRef}>
      <button className="ws-current" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}>
        <span className="ws-badge" aria-hidden="true">{current.name[0]?.toUpperCase()}</span>
        <span className="ws-current-name">{current.name}</span>
        <span className="ws-caret" aria-hidden="true">▾</span>
      </button>

      {open && (
        <div className="ws-menu" role="listbox" aria-label="Workspaces">
          <div className="ws-menu-label">Workspaces</div>
          {workspaces.map((w) => (
            <button key={w.id} role="option" aria-selected={w.id === currentId}
              className={`ws-item ${w.id === currentId ? 'active' : ''}`}
              onClick={() => { if (w.id !== currentId) onSwitch(w.id); close(); }}>
              <span className="ws-badge small" aria-hidden="true">{w.name[0]?.toUpperCase()}</span>
              <span className="ws-item-name">{w.name}</span>
              <span className="ws-item-count">{w.project_count}</span>
              {w.id === currentId && <span className="ws-check" aria-hidden="true">✓</span>}
            </button>
          ))}

          <div className="ws-menu-sep" />
          {isGuest ? (
            <div className="ws-menu-note">Create a free account to add more workspaces.</div>
          ) : creating ? (
            <form className="ws-create" onSubmit={create}>
              <input autoFocus maxLength={50} placeholder="Workspace name, e.g. College" value={name}
                onChange={(e) => { setName(e.target.value); setError(''); }} disabled={saving} aria-label="New workspace name" />
              {error && <div className="ws-error" role="alert">{error}</div>}
              <div className="ws-create-actions">
                <button type="button" onClick={() => { setCreating(false); setName(''); setError(''); }}>Cancel</button>
                <button type="submit" className="primary" disabled={saving}>{saving ? 'Creating...' : 'Create'}</button>
              </div>
            </form>
          ) : (
            <button className="ws-action" onClick={() => setCreating(true)}>+ New workspace</button>
          )}
          <button className="ws-action" onClick={() => { close(); onManage(); }}>Manage workspaces</button>
        </div>
      )}
    </div>
  );
}
