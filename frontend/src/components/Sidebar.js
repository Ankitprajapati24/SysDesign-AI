import { useEffect, useRef, useState } from 'react';
import Icon from './Icons';
import Logo from './Logo';
import WorkspaceSwitcher from './WorkspaceSwitcher';


export default function Sidebar({
  user,
  usage,
  projects,
  currentProjectId,
  onSelectProject,
  onNewProject,
  onDeleteProject,
  onRenameProject,
  onViewAdmin,
  onOpenSettings,
  workspaces = [],
  currentWorkspaceId,
  onSwitchWorkspace,
  onCreateWorkspace,
  onManageWorkspaces,
  onOpenFeedback,
  feedbackUnread = 0,
  onOpenMyReports,
  onOpenAbout,
  onOpenTour,
  onLogout,
  colorMode,
  setColorMode,
  mobileOpen,
  onCloseSidebar,
  isCollapsed,
  onCollapse,
  onExpand,
  searchSignal = 0,
  onConvertGuest,
}) {
  const [editingProjectId, setEditingProjectId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [query, setQuery] = useState('');
  const searchRef = useRef(null);
  // "Search" from the rail or Ctrl+K: focus the project filter once the sidebar is open
  useEffect(() => {
    if (searchSignal) setTimeout(() => searchRef.current?.focus(), 60);
  }, [searchSignal]);
  const q = query.trim().toLowerCase();
  const shown = q ? projects.filter((p) => (p.title || 'Untitled').toLowerCase().includes(q)) : projects;

  const getDisplayName = (email) => {
    if (!email) return 'User';
    if (email.startsWith('guest_') && email.endsWith('@archflow.guest')) {
      const parts = email.split('@')[0].split('_');
      const nameParts = parts.slice(1, -1);
      if (nameParts.length > 0) {
        const cleanName = nameParts.join(' ');
        return cleanName === 'Guest' ? 'Guest' : cleanName + ' (Guest)';
      }
      return 'Guest';
    }
    return email;
  };

  const handleStartEdit = (p) => {
    setEditingProjectId(p.id);
    setEditTitle(p.title || '');
  };

  const handleFinishEdit = async (id) => {
    if (!editTitle.trim()) { setEditingProjectId(null); return; }
    setEditingProjectId(null);
    onRenameProject(id, editTitle.trim());
  };

  const handleProjectSelect = (p) => {
    onSelectProject(p);
    if (onCloseSidebar) onCloseSidebar();
  };

  const handleNewProjectClick = () => {
    onNewProject();
    if (onCloseSidebar) onCloseSidebar();
  };

  const initial = (user?.display_name || getDisplayName(user?.email))[0]?.toUpperCase() || 'U';
  const ws = workspaces.find((w) => w.id === currentWorkspaceId);

  // Folded sidebar: a narrow rail of icons instead of disappearing completely.
  if (isCollapsed && !mobileOpen) {
    const Btn = ({ icon, label, onClick, className = '', children }) => (
      <button type="button" className={`rail-btn ${className}`} onClick={onClick} aria-label={label} data-tip={label}>
        {children || <Icon name={icon} />}
      </button>
    );
    return (
      <nav className="sidebar-rail" aria-label="Sidebar (folded)">
        <button type="button" className="rail-logo" onClick={onExpand} aria-label="Open sidebar" data-tip="ArchFlow">
          <Logo size={26} variant="tile" />
        </button>
        <Btn icon="sidebarExpand" label="Open sidebar · Ctrl B" onClick={onExpand} />
        <Btn icon="plus" label="New design" onClick={handleNewProjectClick} className="rail-new" />
        <Btn icon="search" label="Search projects · Ctrl K" onClick={() => onExpand({ search: true })} />
        <span className="rail-sep" aria-hidden="true" />
        <Btn label={`Workspace: ${ws?.name || 'My Workspace'}`} onClick={onExpand} className="rail-ws">
          <span className="rail-ws-badge">{(ws?.name || 'M')[0].toUpperCase()}</span>
        </Btn>
        <Btn icon="folders" label={`Projects (${projects.length})`} onClick={onExpand} />
        {user?.role === 'admin' && <Btn icon="shield" label="Admin panel" onClick={onViewAdmin} />}
        <div className="rail-bottom">
          <Btn icon="feedback" label="Send feedback" onClick={onOpenFeedback}>
            {feedbackUnread > 0 ? <><Icon name="feedback" /><span className="rail-dot" /></> : null}
          </Btn>
          <Btn icon="settings" label="Settings" onClick={onOpenSettings} />
          <Btn label={user?.display_name || getDisplayName(user?.email)} onClick={onOpenSettings} className="rail-avatar">
            <span className="user-avatar">{initial}</span>
          </Btn>
        </div>
      </nav>
    );
  }

  return (
    <div className={`sidebar ${mobileOpen ? 'mobile-open' : ''} ${isCollapsed ? 'collapsed' : ''}`}>
      {/* Top row: logo + new button */}
      <div className="sidebar-top">
        <div className="sidebar-logo">
          <Logo size={28} animate="intro" />
          <span className="sidebar-logo-name">ArchFlow</span>
        </div>
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          <button className="sidebar-new-btn" onClick={handleNewProjectClick}>
            + New
          </button>
          {!mobileOpen && onCollapse && (
            <button
              className="sidebar-collapse-btn"
              onClick={onCollapse}
              aria-label="Fold sidebar"
              data-tip="Fold sidebar · Ctrl B"
            >
              <Icon name="sidebarCollapse" />
            </button>
          )}
          {mobileOpen && onCloseSidebar && (
            <button
              onClick={onCloseSidebar}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-sec)',
                cursor: 'pointer',
                fontSize: '18px',
                padding: '4px 6px',
                lineHeight: 1,
                borderRadius: '4px',
              }}
              title="Close menu"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Projects list */}
      <WorkspaceSwitcher
        workspaces={workspaces}
        currentId={currentWorkspaceId}
        isGuest={user?.role === 'guest'}
        onSwitch={(id) => { onSwitchWorkspace(id); }}
        onCreate={onCreateWorkspace}
        onManage={onManageWorkspaces}
      />

      <div className="sidebar-section-label">Projects</div>
      {projects.length > 0 && (
        <label className="sidebar-search">
          <Icon name="search" size={14} />
          <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search projects"
            aria-label="Search projects" onKeyDown={(e) => { if (e.key === 'Escape') { setQuery(''); e.currentTarget.blur(); } }} />
          <kbd>Ctrl K</kbd>
        </label>
      )}
      <div className="sidebar-list">
        {projects.length === 0 ? (
          <div className="sidebar-empty">No projects yet. Create one above.</div>
        ) : shown.length === 0 ? (
          <div className="sidebar-empty">No project matches “{query}”.</div>
        ) : (
          shown.map((p) => (
            <div
              key={p.id}
              className={`project-item ${p.id === currentProjectId ? 'active' : ''}`}
              onClick={() => editingProjectId !== p.id && handleProjectSelect(p)}
              onDoubleClick={() => handleStartEdit(p)}
            >
              <div className="p-icon">◈</div>
              <div className="p-meta">
                {editingProjectId === p.id ? (
                  <input
                    className="p-name-edit"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    onBlur={() => handleFinishEdit(p.id)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleFinishEdit(p.id); }}
                    autoFocus
                  />
                ) : (
                  <div className="p-name">{p.title || 'Untitled'}</div>
                )}
                <div className="p-date">
                  {p.created_at ? new Date(p.created_at).toLocaleDateString() : ''}
                </div>
              </div>
              <button
                className="p-del"
                onClick={(e) => { e.stopPropagation(); onDeleteProject(p.id); }}
                title="Delete project"
              >
                ✕
              </button>
            </div>
          ))
        )}
      </div>

      {/* Admin button (only for admins) */}
      {user?.role === 'admin' && (
        <div className="sidebar-admin-btn" id="adminSidebarButton">
          <button onClick={onViewAdmin}>
            🛡 Admin Panel
          </button>
        </div>
      )}

      {/* Guest convert banner */}
      {user?.role === 'guest' && (
        <div className="sidebar-guest-convert-box" style={{ padding: '12px', margin: '8px', background: 'rgba(240, 136, 62, 0.08)', border: '1px solid rgba(240, 136, 62, 0.2)', borderRadius: '8px', fontSize: '12px' }}>
          <div style={{ color: 'var(--warn-text, #f0883e)', fontWeight: 'bold', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '4px' }}>
            ⚠️ Guest Session
          </div>
          <p style={{ margin: '0 0 8px 0', color: 'var(--text-sec)', lineHeight: '1.4' }}>Save your projects permanently by converting to a free account.</p>
          <button
            className="sidebar-convert-btn"
            style={{ width: '100%', background: 'var(--accent, #2f81f7)', color: '#fff', border: 'none', padding: '6px', borderRadius: '4px', cursor: 'pointer', fontWeight: '500' }}
            onClick={onConvertGuest}
          >
            Upgrade Account
          </button>
        </div>
      )}

      {/* Bottom settings */}
      <div className="sidebar-bottom">
        <UsageMeter usage={usage} />
        <div className="sidebar-feedback-row">
          <button className="sidebar-feedback-btn" onClick={onOpenFeedback}>💬 Send feedback</button>
          <button className="sidebar-about-btn" onClick={onOpenAbout} title="About ArchFlow and its developer">ⓘ About</button>
          {onOpenTour && <button className="sidebar-about-btn" onClick={onOpenTour} title="A quick walk through ArchFlow">Take the tour</button>}
          {feedbackUnread > 0 && (
            <button className="sidebar-reports-badge" onClick={onOpenMyReports}
              title="New replies to your reports">
              {feedbackUnread} new {feedbackUnread === 1 ? 'reply' : 'replies'}
            </button>
          )}
        </div>

        {/* User info + logout */}
        <div className="sidebar-user">
          <button className="sidebar-user-link" onClick={onOpenSettings} title="Account settings">
            <div className="user-avatar">
              {(user?.display_name || getDisplayName(user?.email))[0]?.toUpperCase() || 'U'}
            </div>
            <div className="user-email" title={user?.email}>
              {user?.display_name || getDisplayName(user?.email)}
            </div>
            <svg className="sidebar-settings-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
          <button className="logout-btn" onClick={onLogout}>Logout</button>
        </div>
      </div>
    </div>
  );
}


// Today's free usage, always visible so the daily limit is never a surprise.
// Hidden for guests (they can't generate) and admins (no limit).
function UsageMeter({ usage }) {
  if (!usage || usage.ai_limit == null || usage.role === 'guest') return null;
  const left = Math.max(usage.ai_limit - usage.ai_used, 0);
  const pct = Math.min(100, (usage.ai_used / usage.ai_limit) * 100);
  const resets = usage.ai_resets_at ? new Date(usage.ai_resets_at) : null;
  const resetText = resets ? `The oldest use frees up at ${resets.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Limits reset 24 hours after each use';
  return (
    <div className={`usage-side ${left <= 1 ? 'low' : left <= 3 ? 'warn' : ''}`} title={resetText}>
      <div className="usage-side-row"><span className="usage-side-label">TODAY</span><span><b>{left}</b> of {usage.ai_limit} designs and edits left</span></div>
      <div className="usage-side-track" role="progressbar" aria-label="AI designs and edits used today"
        aria-valuemin={0} aria-valuemax={usage.ai_limit} aria-valuenow={usage.ai_used}>
        <div className="usage-side-fill" style={{ width: `${pct}%` }} />
      </div>
      {usage.project_limit != null && (
        <div className="usage-side-row usage-side-sub"><span>Projects</span><span>{usage.projects} of {usage.project_limit}</span></div>
      )}
    </div>
  );
}
