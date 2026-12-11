import { useState, useEffect, useRef, useCallback } from "react";
import { API_BASE } from "./config";
import { copyToClipboard } from "./utils/clipboard";
import { exportDocument, FORMATS } from "./utils/exportDocument";
import GenerateOptions, { DEFAULT_OPTIONS } from "./components/GenerateOptions";
import { designDiff, hasChanges } from "./utils/designDiff";
import ChatText from "./components/ChatText";
import Deck from "./components/Deck";
import Auth from "./components/Auth";
import PasswordInput from "./components/PasswordInput";
import VerifyEmailModal from "./components/VerifyEmailModal";
import AccountSettings from "./components/AccountSettings";
import FeedbackModal from "./components/FeedbackModal";
import { addCrumb, noteError } from "./utils/telemetry";
import Sidebar from "./components/Sidebar";
import ShareModal from "./components/ShareModal";
import { apiFetch, onSessionEvents, renewSession, session } from "./utils/api";
import ShareViewer from "./components/ShareViewer";
import AdminPanel from "./components/AdminPanel";
import SRSView from "./components/SRSView";
import DiagramView from "./components/DiagramView";
import SQLView from "./components/SQLView";
import Landing from "./components/Landing";
import ArtifactLoading from "./components/ArtifactLoading";
import Logo from "./components/Logo";
import ProductTour, { FIRST_TOUR, DESIGN_TIPS } from "./components/ProductTour";
import ThemeToggle from "./components/ThemeToggle";
import Icon from "./components/Icons";
import GoogleButton, { warmUpGoogle } from "./components/GoogleButton";
import Legal from "./components/Legal";
import "./App.css";

const AUTH_PATHS = {
  "/login": "login",
  "/signup": "register",
  "/forgot-password": "forgot",
  "/reset-password": "forgot", // old emailed links land on the code form
};
const MODE_PATHS = { login: "/login", register: "/signup", forgot: "/forgot-password" };

// Starter templates on the empty workspace; each has a tiny diagram thumbnail.
const TEMPLATES = [
  { title: "E-commerce", text: "Online store with products, cart, orders, and payment flow", thumb: "chain",
    prompt: "E-commerce Store: Online store with products, cart, orders, and payment flow" },
  { title: "Social app", text: "User profiles, posts, comments, likes, and following system", thumb: "graph",
    prompt: "Social Networking App: User profiles, posts, comments, likes, and following system" },
  { title: "Booking system", text: "Appointments, availability calendar, reminders, and notifications", thumb: "flow",
    prompt: "Booking System: Appointments, availability calendar, reminders, and notifications" },
  { title: "SaaS dashboard", text: "Teams, roles, subscription plans, usage tracking, and billing", thumb: "layers",
    prompt: "SaaS Dashboard: Teams, roles, subscription plans, usage tracking, and billing" },
];

// A small diagram sketch (boxes and connectors) drawn like the documents ArchFlow makes.
function TemplateThumb({ kind }) {
  const box = (x, y, w = 18, h = 11) => <rect x={x} y={y} width={w} height={h} rx="2.5" />;
  const shapes = {
    chain: <>{box(4, 12)}{box(31, 12)}{box(58, 12)}<path d="M22 17.5h9M49 17.5h9" /></>,
    graph: <>{box(31, 3)}{box(6, 22)}{box(56, 22)}<path d="M40 14L15 22M40 14l25 8" /></>,
    flow: <>{box(4, 4)}{box(31, 12)}{box(58, 20)}<path d="M22 9.5h4v8h5M49 17.5h4v8h5" /></>,
    layers: <>{box(10, 3, 56, 8)}{box(10, 14, 56, 8)}{box(10, 25, 56, 8)}</>,
  };
  return (
    <svg className="template-thumb" viewBox="0 0 80 36" aria-hidden="true">{shapes[kind]}</svg>
  );
}

function App() {
  // App views: 'loading' | 'landing' | 'auth' | 'workspace' | 'admin' | 'share'
  const [view, setView] = useState("loading");
  const [authMode, setAuthMode] = useState("login");

  const [token, setToken] = useState("");
  const [user, setUser] = useState(null);
  // Workspaces: named groups of projects; the sidebar shows one at a time.
  const [workspaces, setWorkspaces] = useState([]);
  const [currentWorkspaceId, setCurrentWorkspaceId] = useState(null);
  const workspaceRef = useRef(null);
  const [settingsSection, setSettingsSection] = useState("profile");
  const [deckSheet, setDeckSheet] = useState(null);  // sheet the pitch deck opens at
  const [legalPage, setLegalPage] = useState("privacy");  // "privacy" | "terms"
  const openDeck = (sheet = null) => { setDeckSheet(sheet); navigate("/deck"); };
  // Soft email verification: null, or { justSignedUp } while the popup is open.
  const [verifyModal, setVerifyModal] = useState(null);

  const [projects, setProjects] = useState([]);
  const [currentProjectId, setCurrentProjectId] = useState(null);
  const [projectTitle, setProjectTitle] = useState("");
  const [isSaved, setIsSaved] = useState(true);

  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("srs");
  // What to generate for a new project (documents, diagrams, DFD levels, SRS standard).
  const [genOptions, setGenOptions] = useState(DEFAULT_OPTIONS);
  const [dfdLevel, setDfdLevel] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  // True while the assistant is answering a chat message.
  const [chatThinking, setChatThinking] = useState(false);
  const [currentArtifacts, setCurrentArtifacts] = useState(null);

  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [shareToken, setShareToken] = useState(null);
  const [usage, setUsage] = useState(null);

  const [isConvertModalOpen, setIsConvertModalOpen] = useState(false);
  const [tour, setTour] = useState(null); // null | "first" | "tips"
  const [convertEmail, setConvertEmail] = useState("");
  const [convertPassword, setConvertPassword] = useState("");
  const [convertError, setConvertError] = useState("");
  const [convertLoading, setConvertLoading] = useState(false);

  const [toasts, setToasts] = useState([]);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  // Dark/light mode: the header toggle, remembered in this browser only.
  // The brand colour is fixed for everyone (App.css, "Brand colour").
  const [colorMode, setColorMode] = useState(() => localStorage.getItem("color-mode") || "light"); // new visitors start in light mode
  // Layout preferences: saved to each user's own account (never shared
  // between accounts); reset to the defaults on sign-out.
  const [chatSide, setChatSide] = useState("left");
  const [defaultTab, setDefaultTab] = useState("srs");
  const [docNav, setDocNav] = useState("tabs"); // document list: "tabs" on top or a "side" list
  const chatSideRef = useRef(chatSide);
  const defaultTabRef = useRef(defaultTab);
  const panelRef = useRef(null);
  // True once this account's saved preferences are applied; only then are
  // changes saved, so one account's choices never end up in another's.
  const prefsLoaded = useRef(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  // Layout controls, remembered in this browser: folded sidebar (icon rail),
  // hidden documents panel, and focus mode (documents fill the screen).
  const readFlag = (k) => { try { return localStorage.getItem(k) === "1"; } catch { return false; } };
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => readFlag("layout-rail"));
  const [panelHidden, setPanelHidden] = useState(() => readFlag("layout-panel-hidden"));
  const [focusMode, setFocusMode] = useState(false);
  const [searchSignal, setSearchSignal] = useState(0);
  const [mobileActiveView, setMobileActiveView] = useState("chat");

  // Resizable artifacts panel (desktop only)
  const [panelWidth, setPanelWidth] = useState(() => {
    const saved = parseInt(localStorage.getItem("panel-width"), 10);
    return saved && saved > 200 ? saved : 480;
  });
  const isResizing = useRef(false);
  const containerRef = useRef(null);

  const startResize = useCallback((e) => {
    isResizing.current = true;
    e.preventDefault();

    const onMove = (me) => {
      if (!isResizing.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const newWidth = chatSideRef.current === "right" && panelRef.current
        ? me.clientX - panelRef.current.getBoundingClientRect().left
        : rect.right - me.clientX;
      const clamped = Math.min(Math.max(newWidth, 280), rect.width - 320);
      setPanelWidth(clamped);
    };
    const onUp = () => {
      isResizing.current = false;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      // Persist
      setPanelWidth((w) => { localStorage.setItem("panel-width", w); return w; });
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, []);

  // Dark/light mode on the page body (brand colour is fixed in CSS).
  // Start loading Google's sign-in script on the pages where people sign in or sign up
  // (and for guests, who may create an account), so "Continue with Google" works at once.
  useEffect(() => {
    if (view === "landing" || view === "auth" || user?.role === "guest") warmUpGoogle();
  }, [view, user]);

  useEffect(() => {
    try {
      localStorage.setItem("layout-rail", isSidebarCollapsed ? "1" : "0");
      localStorage.setItem("layout-panel-hidden", panelHidden ? "1" : "0");
    } catch { }
  }, [isSidebarCollapsed, panelHidden]);

  const focusModeRef = useRef(false);
  useEffect(() => { focusModeRef.current = focusMode; }, [focusMode]);

  // Keyboard shortcuts: Ctrl/Cmd+B sidebar, Ctrl/Cmd+. documents panel,
  // Ctrl/Cmd+K search projects, Esc leaves focus mode.
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "b") { e.preventDefault(); setIsSidebarCollapsed((c) => !c); }
      else if (mod && e.key === ".") { e.preventDefault(); setFocusMode(false); setPanelHidden((h) => !h); }
      else if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); setIsSidebarCollapsed(false); setSearchSignal((n) => n + 1); }
      else if (e.key === "Escape" && focusModeRef.current) { setFocusMode(false); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    localStorage.setItem("color-mode", colorMode);
    document.body.className = colorMode === "dark" ? "dark" : "";
  }, [colorMode]);

  useEffect(() => {
    chatSideRef.current = chatSide;
    defaultTabRef.current = defaultTab;
  }, [chatSide, defaultTab]);

  // Save layout preferences to the signed-in user's own account (debounced).
  useEffect(() => {
    if (!prefsLoaded.current || !userRef.current) return undefined;
    const t = setTimeout(() => {
      apiFetch(`${API_BASE}/api/account/preferences`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_side: chatSide, default_tab: defaultTab, doc_nav: docNav }),
      }).catch(() => { });
    }, 600);
    return () => clearTimeout(t);
  }, [chatSide, defaultTab, docNav]);

  // Auto-scroll messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, chatThinking]);

  // Auto-grow textarea height
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      const scrollHeight = textareaRef.current.scrollHeight;
      textareaRef.current.style.height = `${Math.min(scrollHeight, 140)}px`;
    }
  }, [inputText]);

  // ── Routing ───────────────────────────────────────────────────────
  // Real URLs: /, /login, /signup, /forgot-password, /reset-password,
  // /app, /admin, /share/<token>, /deck, /privacy, /terms. Netlify serves index.html for all of them.
  const userRef = useRef(null);

  const routeTo = (path) => {
    const current = userRef.current;
    if (path.startsWith("/share/")) {
      const sToken = path.split("/").filter(Boolean)[1];
      if (sToken) {
        setShareToken(sToken);
        setView("share");
        return;
      }
    }
    if (path === "/deck") {  // public pitch deck, signed in or not
      setView("deck");
      return;
    }
    if (path === "/privacy" || path === "/terms") {  // public legal pages, signed in or not
      setLegalPage(path.slice(1));
      setView("legal");
      return;
    }
    const authMode = AUTH_PATHS[path];
    if (authMode) {
      if (current && (authMode === "login" || authMode === "register")) {
        navigate("/app", { replace: true });
        return;
      }
      setAuthMode(authMode);
      setView("auth");
      return;
    }
    if (path === "/app" || path === "/admin" || path === "/settings") {
      if (!current) {
        navigate("/login", { replace: true });
        return;
      }
      if (path === "/admin" && current.role !== "admin") {
        navigate("/app", { replace: true });
        return;
      }
      setView(path === "/admin" ? "admin" : path === "/settings" ? "settings" : "workspace");
      return;
    }
    if (current) {
      navigate("/app", { replace: true });
      return;
    }
    if (path !== "/") window.history.replaceState({}, "", "/");
    setView("landing");
  };

  const navigate = (path, { replace = false } = {}) => {
    addCrumb("nav", path);
    if (window.location.pathname !== path) {
      window.history[replace ? "replaceState" : "pushState"]({}, "", path);
    }
    routeTo(path);
  };

  useEffect(() => {
    const onPop = () => routeTo(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Session ───────────────────────────────────────────────────────
  const clearSessionState = () => {
    session.clear();
    userRef.current = null;
    setToken("");
    setUser(null);
    setUsage(null);
    setVerifyModal(null);
    setGenOptions(DEFAULT_OPTIONS);
    prefsLoaded.current = false;
    setChatSide("left");      // the next account starts from the defaults,
    setDefaultTab("srs");     // never from the previous user's choices
    setDocNav("tabs");
    workspaceRef.current = null;
    setWorkspaces([]);
    setCurrentWorkspaceId(null);
    setProjects([]);
    setCurrentProjectId(null);
    setCurrentArtifacts(null);
    setMessages([]);
  };

  useEffect(() => {
    onSessionEvents({
      renewed: (access) => setToken(access),
      expired: () => {
        if (!userRef.current) return;
        clearSessionState();
        showToast("Your session has expired. Please sign in again.", "err");
        navigate("/login", { replace: true });
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Boot: restore the saved session, then show the page for the current URL.
  useEffect(() => {
    const path = window.location.pathname;
    if (path.startsWith("/share/")) {
      routeTo(path);
      return;
    }
    const fetchMe = async () => {
      const res = await fetch(`${API_BASE}/api/auth/me`, {
        headers: { Authorization: `Bearer ${session.access()}` },
      });
      return res.ok ? res.json() : null;
    };
    const restore = async () => {
      let me = null;
      try {
        if (session.access()) me = await fetchMe();
        if (!me && session.refresh() && (await renewSession())) me = await fetchMe();
      } catch {
        me = null;
      }
      if (me && me.email) {
        handleAuthSuccess(session.access(), me, "", { goTo: path });
      } else {
        session.clear();
        routeTo(path);
      }
    };
    restore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showToast = (message, type = "ok") => {
    const id = Date.now() + Math.random();
    if (type === "err") noteError(message);  // so "Report" can include it
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, type === "err" ? 7000 : 3000);  // errors stay longer: time to click "Report"
  };

  // Feedback form: null, or { kind, withError } while open.
  const [feedback, setFeedback] = useState(null);
  const [feedbackUnread, setFeedbackUnread] = useState(0);
  const openFeedback = (kind = "bug", withError = false) => setFeedback({ kind, withError });

  const loadFeedbackUnread = async () => {
    try {
      const res = await apiFetch(`${API_BASE}/api/feedback/unread`);
      if (res.ok) setFeedbackUnread((await res.json()).count || 0);
    } catch { }
  };

  // Toasts and the feedback form, shared by every screen.
  const overlays = () => (
    <>
      {feedback && (
        <FeedbackModal
          user={user}
          initialKind={feedback.kind}
          withError={feedback.withError}
          onClose={() => setFeedback(null)}
        />
      )}
      <div className="toast-container">
        {toasts.map(t => (
          <div key={t.id} className={`toast ${t.type}`}>
            {t.type === "ok" ? "✓" : "✕"} {t.message}
            {t.type === "err" && (
              <button className="toast-report-btn" onClick={() => {
                setToasts(prev => prev.filter(x => x.id !== t.id));
                openFeedback("bug", true);
              }}>
                Report
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );

  const loadProjects = async (authToken) => {
    try {
      const ws = workspaceRef.current;
      const res = await apiFetch(`${API_BASE}/api/projects/${ws ? `?workspace_id=${ws}` : ""}`, {
        headers: { Authorization: `Bearer ${authToken || token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setProjects(Array.isArray(data) ? data : []);
      } else if (res.status === 404 && workspaceRef.current) {
        // The workspace was deleted (e.g. on another device): reload the list.
        workspaceRef.current = null;
        loadWorkspaces();
      }
    } catch {
      showToast("Failed to load projects sidebar", "err");
    }
  };

  // Loads the workspace list, picks this browser's last workspace (or the
  // default), then loads its projects.
  const loadWorkspaces = async (preferId) => {
    try {
      const res = await apiFetch(`${API_BASE}/api/workspaces`);
      if (!res.ok) return;
      const list = await res.json();
      setWorkspaces(list);
      const wanted = preferId ?? workspaceRef.current ?? Number(localStorage.getItem("workspace-id"));
      const chosen = list.find(w => w.id === wanted) || list.find(w => w.is_default) || list[0];
      if (chosen) {
        workspaceRef.current = chosen.id;
        setCurrentWorkspaceId(chosen.id);
        localStorage.setItem("workspace-id", String(chosen.id));
      }
      loadProjects();
    } catch { }
  };

  const refreshWorkspaceCounts = async () => {
    try {
      const res = await apiFetch(`${API_BASE}/api/workspaces`);
      if (res.ok) setWorkspaces(await res.json());
    } catch { }
  };

  const switchWorkspace = (id) => {
    workspaceRef.current = id;
    setCurrentWorkspaceId(id);
    localStorage.setItem("workspace-id", String(id));
    handleNewProject();
    setProjects([]);
    loadProjects();
  };

  const createWorkspace = async (name) => {
    const res = await apiFetch(`${API_BASE}/api/workspaces`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(Array.isArray(data.detail)
        ? data.detail.map(d => d.msg?.replace(/^Value error, /, "")).join(" ")
        : data.detail || "Could not create the workspace");
    }
    showToast(`Workspace “${data.name}” created`, "ok");
    handleNewProject();
    await loadWorkspaces(data.id);
  };

  const handleAuthSuccess = (accessToken, loggedInUser, refreshToken = "", { goTo = "/app", justSignedUp = false } = {}) => {
    session.save(accessToken, refreshToken);
    // Signing up never asks for a code; the popup suggests verifying, and "Later" is fine.
    if (justSignedUp && !loggedInUser?.email_verified) setVerifyModal({ justSignedUp: true });
    userRef.current = loggedInUser;
    setToken(accessToken);
    setUser(loggedInUser);
    loadWorkspaces();
    loadUsage();
    loadAccount();
    loadFeedbackUnread();
    // After login from /login or /signup, open the workspace; on page load keep the URL.
    navigate(AUTH_PATHS[goTo] || goTo === "/" ? "/app" : goTo, { replace: true });
  };

  const loadAccount = async () => {
    try {
      const res = await apiFetch(`${API_BASE}/api/account`);
      if (!res.ok) return;
      const acc = await res.json();
      // This account's own choices, or the defaults if it never saved any.
      const p = acc.preferences || {};
      prefsLoaded.current = false;
      setChatSide(p.chat_side || "left");
      setDefaultTab(p.default_tab || "srs");
      setDocNav(p.doc_nav || "tabs");
      setUser(prev => {
        const merged = prev ? { ...prev, display_name: acc.display_name, email_verified: acc.email_verified } : prev;
        userRef.current = merged;
        return merged;
      });
      // Let the applied values settle before changes start saving again.
      setTimeout(() => { prefsLoaded.current = true; }, 0);
    } catch { }
  };

  // Called by the settings page after a password change or "sign out other
  // devices": the server returns fresh tokens for this device.
  const handleNewTokens = (tokens) => {
    session.save(tokens.access_token, tokens.refresh_token);
    setToken(tokens.access_token);
  };

  const updateUserFields = (fields) => {
    setUser(prev => {
      const merged = { ...prev, ...fields };
      userRef.current = merged;
      return merged;
    });
  };

  // Tab -> artifact key. DFD has three levels; the tab shows the chosen one.
  const TAB_KEYS = {
    srs: "srs", architecture: "architecture_mermaid", erd: "erd_mermaid", class: "class_diagram_mermaid",
    sequence: "sequence_diagram_mermaid", flowchart: "flowchart_mermaid", usecase: "use_case_diagram_mermaid",
    activity: "activity_diagram_mermaid", sql: "sql_schema",
  };
  const DFD_KEYS = { 0: "dfd_level0_mermaid", 1: "dfd_mermaid", 2: "dfd_level2_mermaid" };
  const TAB_ORDER = ["srs", "architecture", "erd", "class", "usecase", "sequence", "activity", "flowchart", "dfd", "sql"];
  const dfdLevels = (artifacts) => [0, 1, 2].filter((l) => artifacts?.[DFD_KEYS[l]]);
  const hasTab = (artifacts, tab) => (tab === "dfd" ? dfdLevels(artifacts).length > 0 : !!artifacts?.[TAB_KEYS[tab]]);

  // Default view: which tab opens after generating or opening a project
  // (falls back to the first tab the project has).
  const openDefaultTab = (artifacts) => {
    const wanted = defaultTabRef.current;
    const levels = dfdLevels(artifacts);
    if (levels.length) setDfdLevel(levels.includes(1) ? 1 : levels[0]);
    setActiveTab(hasTab(artifacts, wanted) ? wanted : (TAB_ORDER.find((t) => hasTab(artifacts, t)) || "srs"));
  };

  const handleEmailVerified = () => {
    setUser(prev => {
      const verified = { ...prev, email_verified: true };
      userRef.current = verified;
      return verified;
    });
    loadUsage();
  };

  const loadUsage = async () => {
    try {
      const res = await apiFetch(`${API_BASE}/api/auth/usage`);
      if (res.ok) setUsage(await res.json());
    } catch { }
  };

  const handleLogout = async () => {
    const refresh = session.refresh();
    try {
      // Revoke the refresh token on the server, so the session really ends.
      await fetch(`${API_BASE}/api/auth/logout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ refresh_token: refresh || null }),
      });
    } catch { }
    clearSessionState();
    navigate("/login", { replace: true });
  };

  const handleGuestLogin = async (name) => {
    let cleanName = name ? name.trim() : "Guest";
    if (!cleanName) cleanName = "Guest";

    setView("loading");
    try {
      const res = await fetch(`${API_BASE}/api/auth/guest?name=${encodeURIComponent(cleanName)}`, {
        method: "POST"
      });
      const d = await res.json();
      if (d.access_token) {
        const meRes = await fetch(`${API_BASE}/api/auth/me`, {
          headers: { Authorization: `Bearer ${d.access_token}` }
        });
        const loggedInUser = await meRes.json();
        handleAuthSuccess(d.access_token, loggedInUser, d.refresh_token);
        showToast(`Logged in as Guest: ${cleanName}!`, "ok");
      } else {
        showToast(d.detail || "Failed to initiate guest session", "err");
        setView("auth");
      }
    } catch (err) {
      showToast("Server error during guest login", "err");
      setView("auth");
    }
  };

  const handleConvertGuestSubmit = async (e) => {
    e.preventDefault();
    if (!convertEmail || !convertPassword) {
      setConvertError("All fields are required");
      return;
    }
    setConvertError("");
    setConvertLoading(true);
    try {
      const res = await apiFetch(`${API_BASE}/api/auth/convert`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ email: convertEmail, password: convertPassword })
      });
      const d = await res.json();
      if (res.ok) {
        showToast("Account created. You can generate designs now.", "ok");
        setUser(prev => {
          const upgraded = { ...prev, role: "user", email: convertEmail.toLowerCase(), email_verified: false };
          userRef.current = upgraded;
          return upgraded;
        });
        loadUsage();
        setIsConvertModalOpen(false);
        setVerifyModal({ justSignedUp: true });
        setConvertEmail("");
        setConvertPassword("");
      } else {
        setConvertError(d.detail || "Conversion failed");
      }
    } catch (err) {
      setConvertError("Server error during conversion");
    } finally {
      setConvertLoading(false);
    }
  };

  const handleSelectProject = (proj) => {
    setCurrentProjectId(proj.id);
    setProjectTitle(proj.title || "Untitled Project");
    setIsSaved(true);
    setMessages([]);
    setCurrentArtifacts(null);

    // Reconstruct artifacts
    let content = {};
    if (proj.artifacts?.length) {
      proj.artifacts.forEach(art => {
        if (art.artifact_type === 'srs') {
          try { content.srs = JSON.parse(art.content); } catch { content.srs = art.content; }
        } else {
          content[art.artifact_type] = art.content;
        }
      });
    }

    if (proj.description) {
      setMessages([{ id: "desc", role: "user", text: proj.description }]);
    }

    if (content && Object.keys(content).length > 0) {
      setCurrentArtifacts(content);
      openDefaultTab(content);
      setMessages(prev => [
        ...prev,
        {
          id: "artifacts-ready",
          role: "assistant",
          text: "Here are the design doc artifacts generated for this project. Explore the tabs on the right side.",
          withChips: true
        }
      ]);
    } else if (proj.description) {
      setMessages(prev => [
        ...prev,
        { id: "no-artifacts", role: "assistant", text: "No artifacts have been generated for this project yet." }
      ]);
    }
    loadChatHistory(proj.id);
  };

  // The saved conversation for a project (questions, answers, changes).
  const loadChatHistory = async (projectId) => {
    try {
      const res = await apiFetch(`${API_BASE}/api/projects/${projectId}/chat`);
      if (!res.ok) return;
      const rows = await res.json();
      if (!rows.length) return;
      setMessages(prev => [
        ...prev,
        ...rows.map((m, i) => ({ id: `hist-${projectId}-${i}`, role: m.role, text: m.content, intent: m.intent })),
      ]);
    } catch { }
  };

  // Onboarding (remembered per account in this browser):
  // - "first": a short tour the first time the account opens the app (and from
  //   "Take the tour" in the sidebar), ending with the first design as the goal;
  // - "tips": shown once, after the first design appears (refine, export, feedback).
  const tourKey = user ? `af-tour-done:${user.id}` : null;
  const tipsKey = user ? `af-tips-done:${user.id}` : null;
  useEffect(() => {
    if (view !== "workspace" || !tourKey || verifyModal || tour || localStorage.getItem(tourKey)) return;
    const t = setTimeout(() => setTour("first"), 600); // let the layout settle first
    return () => clearTimeout(t);
  }, [view, tourKey, verifyModal, tour]);
  useEffect(() => {
    if (view !== "workspace" || !tipsKey || !currentArtifacts || loading || tour || localStorage.getItem(tipsKey)) return;
    const t = setTimeout(() => setTour("tips"), 900);
    return () => clearTimeout(t);
  }, [view, tipsKey, currentArtifacts, loading, tour]);
  const closeTour = () => {
    const key = tour === "tips" ? tipsKey : tourKey;
    if (key) localStorage.setItem(key, "1");
    setTour(null);
  };
  const TOUR_EXAMPLE = "A college library system where students borrow books, librarians manage fines, and reminders go out by email.";
  const finishFirstTour = () => {
    closeTour();
    if (userRef.current?.role === "guest") setIsConvertModalOpen(true);
    else setTimeout(() => textareaRef.current?.focus(), 50);
  };

  const handleNewProject = () => {
    setCurrentProjectId(null);
    setProjectTitle("");
    setIsSaved(true);
    setMessages([]);
    setCurrentArtifacts(null);
  };

  const handleDeleteProject = async (id) => {
    if (!window.confirm("Delete this project permanently?")) return;
    try {
      const res = await apiFetch(`${API_BASE}/api/projects/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        showToast("Project deleted", "ok");
        refreshWorkspaceCounts();
        if (currentProjectId === id) {
          handleNewProject();
        }
        loadProjects();
        loadUsage();
      } else {
        const d = await res.json();
        throw new Error(d.detail || "Failed to delete");
      }
    } catch (e) {
      showToast(e.message, "err");
    }
  };

  const handleRenameProject = async (id, newTitle) => {
    try {
      const res = await apiFetch(`${API_BASE}/api/projects/${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ title: newTitle })
      });
      if (res.ok) {
        showToast("Renamed successfully", "ok");
        if (currentProjectId === id) {
          setProjectTitle(newTitle);
        }
        loadProjects();
      } else {
        const d = await res.json();
        throw new Error(d.detail || "Rename failed");
      }
    } catch (e) {
      showToast(e.message, "err");
    }
  };

  const updateLocalArtifact = (key, val) => {
    setCurrentArtifacts(prev => {
      if (!prev) return prev;
      const updated = { ...prev, [key]: val };
      setIsSaved(false);
      return updated;
    });
  };

  const handleSaveProjectChanges = async () => {
    if (!currentProjectId || !currentArtifacts) return;
    try {
      const artifactsList = Object.keys(currentArtifacts).map(key => {
        const val = currentArtifacts[key];
        return {
          artifact_type: key,
          content: typeof val === 'object' ? JSON.stringify(val) : val
        };
      });

      const res = await apiFetch(`${API_BASE}/api/projects/${currentProjectId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          title: projectTitle,
          artifacts: artifactsList
        })
      });

      if (res.ok) {
        showToast("Project saved successfully!", "ok");
        setIsSaved(true);
        loadProjects();
      } else {
        const d = await res.json();
        throw new Error(d.detail || "Failed to save project");
      }
    } catch (e) {
      showToast(e.message, "err");
    }
  };

  const handleSaveProjectName = () => {
    if (!currentProjectId || !projectTitle.trim()) return;
    const p = projects.find(x => x.id === currentProjectId);
    if (p && p.title === projectTitle.trim()) return;
    handleRenameProject(currentProjectId, projectTitle.trim());
  };

  // A message on an open project edits its design model instead of
  // starting a new project. Every artifact is re-rendered from the model.
  const triggerEdit = async (instruction, { showUser = true } = {}) => {
    if (!isSaved && !window.confirm(
      "You have unsaved manual edits. Applying an AI change will replace them. Continue?"
    )) {
      if (showUser) setInputText(instruction);
      return;
    }
    if (showUser) setMessages(prev => [...prev, { id: Date.now() + "-user", role: "user", text: instruction }]);
    setLoading(true);
    setPanelHidden(false);
    try {
      const res = await apiFetch(`${API_BASE}/api/projects/${currentProjectId}/edit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ instruction })
      });
      const result = await res.json();
      if (!res.ok || !result.success) {
        throw new Error(result.detail || "Update failed");
      }
      const changes = designDiff(currentArtifacts, result.data);
      const diff = hasChanges(changes) ? changes : null;
      setCurrentArtifacts(result.data);
      setIsSaved(true);

      const lines = [];
      if (result.summary?.length) lines.push(...result.summary);
      if (result.changes?.length) {
        lines.push("", "Changes:", ...result.changes.map(c => `• ${c}`));
      }
      setMessages(prev => [
        ...prev,
        {
          id: Date.now() + "-assistant",
          role: "assistant",
          text: lines.length ? lines.join("\n") : "Done. No structural changes were needed.",
          withChips: true,
          diff,
          undoToVersion: result.version > 1 ? result.version - 1 : null
        }
      ]);
      loadProjects();
      loadUsage();
    } catch (err) {
      setMessages(prev => [
        ...prev,
        { id: Date.now() + "-err", role: "assistant", text: `Sorry, I couldn't apply that change: ${err.message}` }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleUndo = async (version) => {
    try {
      const res = await apiFetch(`${API_BASE}/api/projects/${currentProjectId}/versions/${version}/restore`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` }
      });
      const result = await res.json();
      if (!res.ok || !result.success) throw new Error(result.detail || "Undo failed");
      setCurrentArtifacts(result.data);
      setIsSaved(true);
      setMessages(prev => [
        ...prev.map(m => (m.undoToVersion === version ? { ...m, undoToVersion: null } : m)),
        { id: Date.now() + "-undo", role: "assistant", text: `Restored version ${version}.`, withChips: true }
      ]);
    } catch (e) {
      showToast(e.message, "err");
    }
  };

  // Every message goes to the chat assistant first. It answers questions
  // directly, and only questions that ask for a change (or, before a project
  // exists, a description of a system) start an edit or a generation.
  const triggerGenerate = async (override) => {
    const promptText = (typeof override === "string" ? override : inputText).trim();
    if (!promptText || loading || chatThinking) return;
    // Guests can look around, but generating needs a free account. Keep what they typed.
    if (userRef.current?.role === "guest") {
      if (typeof override === "string") setInputText(promptText);
      setIsConvertModalOpen(true);
      return;
    }
    setInputText("");
    const inProject = !!(currentProjectId && currentArtifacts);
    const history = inProject ? [] : messages
      .filter(m => (m.role === "user" || m.role === "assistant") && typeof m.text === "string")
      .slice(-6).map(m => ({ role: m.role, content: m.text.slice(0, 3000) }));
    setMessages(prev => [...prev, { id: Date.now() + "-user", role: "user", text: promptText }]);
    setChatThinking(true);

    let result;
    try {
      const res = await apiFetch(`${API_BASE}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: promptText, project_id: inProject ? currentProjectId : null, history }),
      });
      result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.detail || "The assistant could not answer");
    } catch (err) {
      setChatThinking(false);
      setMessages(prev => [...prev, { id: Date.now() + "-err", role: "assistant", text: `Sorry, ${err.message}`, intent: "error" }]);
      return;
    }
    setChatThinking(false);
    setMessages(prev => [...prev, {
      id: Date.now() + "-chat", role: "assistant", text: result.reply,
      suggestions: result.suggestions || [], intent: result.intent,
    }]);
    loadUsage();
    if (result.intent === "change" && inProject) return triggerEdit(result.change_request, { showUser: false });
    if (result.intent === "generate" && !inProject) return runGeneration(result.change_request || promptText);
  };

  // Generate a new project from a system description.
  const runGeneration = async (promptText) => {
    setLoading(true);
    setPanelHidden(false);

    try {
      const res = await apiFetch(`${API_BASE}/api/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ description: promptText, workspace_id: workspaceRef.current, options: genOptions })
      });

      const result = await res.json();

      if (!res.ok || !result.success) {
        throw new Error(result.detail || "Generation failed");
      }

      const artifacts = result.data;
      setCurrentArtifacts(artifacts);
      openDefaultTab(artifacts);
      setIsSaved(true);

      if (artifacts.srs?.project_title && !projectTitle) {
        setProjectTitle(artifacts.srs.project_title);
      }

      setMessages(prev => [
        ...prev,
        {
          id: Date.now() + "-assistant",
          role: "assistant",
          text: `I've successfully generated the complete design document suite for ${artifacts.srs?.project_title || "your project"}:`,
          withChips: true
        }
      ]);

      // Automatically reload projects sidebar so new auto-saved project appears
      loadProjects();
      refreshWorkspaceCounts();
      loadUsage();
      if (result["Project ID"]) {
        setCurrentProjectId(result["Project ID"]);
      }
    } catch (err) {
      setMessages(prev => [
        ...prev,
        { id: Date.now() + "-err", role: "assistant", text: `Sorry, generation failed: ${err.message}` }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleUseSuggestion = (suggestionText) => {
    setInputText(suggestionText);
  };

  const handleCopyArtifact = async () => {
    if (!currentArtifacts) return;
    let content = "";
    if (activeTab === "srs" && currentArtifacts.srs) {
      const s = currentArtifacts.srs;
      content = `# SRS: ${s.project_title || "Untitled"}\n\n`;
      content += `## 1. Introduction\n- **Purpose:** ${s.purpose || ""}\n- **Scope:** ${s.scope || ""}\n\n`;
      content += `## 2. User Classes\n${(s.user_classes || []).map(uc => `- ${uc}`).join("\n")}\n\n`;
      content += `## 3. Functional Requirements\n`;
      content += `| ID | Title | Description |\n|---|---|---|\n`;
      content += (s.functional_requirements || []).map(r => `| ${r.id} | ${r.title} | ${r.description} |`).join("\n") + `\n\n`;
      content += `## 4. Non-Functional Requirements\n`;
      content += `| ID | Type | Description |\n|---|---|---|\n`;
      content += (s.non_functional_requirements || []).map(r => `| ${r.id} | ${r.type} | ${r.description} |`).join("\n") + `\n\n`;
      content += `## 5. Constraints\n${(s.constraints || []).map(c => `- ${c}`).join("\n")}\n`;
    } else if (activeTab === "erd") {
      content = currentArtifacts.erd_mermaid;
    } else if (activeTab === "class") {
      content = currentArtifacts.class_diagram_mermaid;
    } else if (activeTab === "sequence") {
      content = currentArtifacts.sequence_diagram_mermaid;
    } else if (activeTab === "flowchart") {
      content = currentArtifacts.flowchart_mermaid;
    } else if (activeTab === "usecase") {
      content = currentArtifacts.use_case_diagram_mermaid;
    } else if (activeTab === "activity") {
      content = currentArtifacts.activity_diagram_mermaid;
    } else if (activeTab === "dfd") {
      content = currentArtifacts[DFD_KEYS[dfdLevel]];
    } else if (activeTab === "sql") {
      content = currentArtifacts.sql_schema;
    } else if (activeTab === "architecture") {
      content = currentArtifacts.architecture_mermaid;
    }

    if (content) {
      const ok = await copyToClipboard(content);
      showToast(ok ? "Copied to clipboard!" : "Copy failed — try again", ok ? "ok" : "err");
    } else {
      showToast("No content to copy", "err");
    }
  };

  // Close the Export menu on an outside click or Escape.
  useEffect(() => {
    if (!exportOpen) return undefined;
    const onDown = (e) => { if (!e.target.closest(".export-menu")) setExportOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setExportOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [exportOpen]);

  // ── Document download (Word / PDF / HTML) ────────────────────────
  const handleExport = async (format, scope = "all") => {
    setExportOpen(false);
    if (!currentArtifacts) {
      showToast("Nothing to download yet", "err");
      return;
    }
    setExporting(true);
    try {
      await exportDocument(currentArtifacts, projectTitle, format, scope);
      showToast(format === "pdf" ? "Opened the print preview: choose “Save as PDF”" : "Download started", "ok");
    } catch (e) {
      console.error(e);
      showToast(e.message || "Could not create the document", "err");
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadArtifact = () => {
    if (!currentArtifacts) return;

    // SRS tab → the SRS as an editable Word document
    if (activeTab === "srs" && currentArtifacts.srs) {
      handleExport("docx", "srs");
      return;
    }

    let content = "";
    let filename = (projectTitle || "project").toLowerCase().replace(/\s+/g, "_");
    let ext = "txt";

    if (activeTab === "erd") {
      content = currentArtifacts.erd_mermaid;
      filename += "_erd";
      ext = "mmd";
    } else if (activeTab === "class") {
      content = currentArtifacts.class_diagram_mermaid;
      filename += "_class_diagram";
      ext = "mmd";
    } else if (activeTab === "sequence") {
      content = currentArtifacts.sequence_diagram_mermaid;
      filename += "_sequence_diagram";
      ext = "mmd";
    } else if (activeTab === "flowchart") {
      content = currentArtifacts.flowchart_mermaid;
      filename += "_flowchart";
      ext = "mmd";
    } else if (activeTab === "usecase") {
      content = currentArtifacts.use_case_diagram_mermaid;
      filename += "_use_case_diagram";
      ext = "mmd";
    } else if (activeTab === "activity") {
      content = currentArtifacts.activity_diagram_mermaid;
      filename += "_activity_diagram";
      ext = "mmd";
    } else if (activeTab === "dfd") {
      content = currentArtifacts[DFD_KEYS[dfdLevel]];
      filename += `_dfd_level${dfdLevel}`;
      ext = "mmd";
    } else if (activeTab === "sql") {
      content = currentArtifacts.sql_schema;
      filename += "_schema";
      ext = "sql";
    } else if (activeTab === "architecture") {
      content = currentArtifacts.architecture_mermaid;
      filename += "_architecture";
      ext = "mmd";
    }

    if (!content) {
      showToast("No content to download", "err");
      return;
    }

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("Downloaded successfully!", "ok");
  };

  if (view === "loading") {
    return (
      <div className="auth-loading-screen">
        <div className="spin" />
        <p>Loading design suite…</p>
      </div>
    );
  }

  if (view === "landing") {
    return (
      <>
        <Landing
          onGetStarted={(mode) => {
            if (mode === "guest") {
              handleGuestLogin();
            } else {
              navigate(MODE_PATHS[mode] || "/login");
            }
          }}
          onGoogleSignIn={(access, me, refresh, opts) => handleAuthSuccess(access, me, refresh, opts)}
          brandName="ArchFlow"
          onOpenDeck={openDeck}
          onFeedback={openFeedback}
          colorMode={colorMode}
          onToggleTheme={() => setColorMode(colorMode === 'dark' ? 'light' : 'dark')}
        />
        {overlays()}
      </>
    );
  }

  if (view === "auth") {
    return (
      <>
        <Auth
          onAuthSuccess={handleAuthSuccess}
          initialMode={authMode}
          onModeChange={(mode) => navigate(MODE_PATHS[mode] || "/login")}
          onGoBack={() => navigate("/")}
          colorMode={colorMode}
          onToggleTheme={() => setColorMode(colorMode === 'dark' ? 'light' : 'dark')}
          onGuestLogin={handleGuestLogin}
        />
        <button className="auth-report-link" onClick={() => openFeedback("bug")}>
          Having trouble? Report a problem
        </button>
        {overlays()}
      </>
    );
  }

  if (view === "share") {
    return <ShareViewer shareToken={shareToken} />;
  }

  if (view === "legal") {
    return (
      <>
        <Legal page={legalPage} onBack={() => navigate(userRef.current ? "/app" : "/")}
          colorMode={colorMode} onToggleTheme={() => setColorMode(colorMode === "dark" ? "light" : "dark")} />
        {overlays()}
      </>
    );
  }

  if (view === "deck") {
    return (
      <>
        <Deck
          onStart={() => navigate(userRef.current ? "/app" : "/signup")}
          onBack={() => navigate(userRef.current ? "/app" : "/")}
          onFeedback={() => openFeedback("idea")}
          initialSheet={deckSheet}
        />
        {overlays()}
      </>
    );
  }

  if (view === "settings") {
    return (
      <>
        <AccountSettings
          user={user}
          chatSide={chatSide} setChatSide={setChatSide}
          docNav={docNav} setDocNav={setDocNav}
          defaultTab={defaultTab} setDefaultTab={setDefaultTab}
          onResetPanelWidth={() => { localStorage.removeItem("panel-width"); setPanelWidth(480); }}
          onBack={() => navigate("/app")}
          onOpenProject={(p) => {
            if (p.workspace_id && p.workspace_id !== workspaceRef.current) switchWorkspace(p.workspace_id);
            navigate("/app");
            handleSelectProject(p);
          }}
          workspaces={workspaces}
          initialSection={settingsSection}
          onWorkspacesChanged={() => loadWorkspaces()}
          onOpenFeedback={() => openFeedback("bug")}
          onReportsSeen={() => setFeedbackUnread(0)}
          onVerifyEmail={() => setVerifyModal({ justSignedUp: false })}
          onUserChange={updateUserFields}
          onNewTokens={handleNewTokens}
          onToast={showToast}
          onAccountDeleted={() => {
            clearSessionState();
            navigate("/", { replace: true });
            showToast("Your account and all its data have been deleted.", "ok");
          }}
        />
        {verifyModal && user && (
          <VerifyEmailModal
            email={user.email}
            justSignedUp={false}
            onClose={() => setVerifyModal(null)}
            onVerified={handleEmailVerified}
          />
        )}
        {overlays()}
      </>
    );
  }

  if (view === "admin") {
    return (
      <>
        <AdminPanel
          token={token}
          onCloseAdmin={() => navigate("/app")}
          onToast={showToast}
        />
        {overlays()}
      </>
    );
  }

  // Follow-up suggestions are shown only under the latest assistant reply.
  const lastAssistantId = [...messages].reverse().find(m => m.role === "assistant")?.id;

  return (
    <div className={`dashboard-container ${isSidebarCollapsed || focusMode ? 'sidebar-rail-active' : ''} ${chatSide === 'right' ? 'chat-right' : ''} ${panelHidden ? 'panel-hidden' : ''} ${focusMode ? 'focus-mode' : ''}`} ref={containerRef}>
      {/* Mobile Drawer Overlay Backdrop */}
      {mobileSidebarOpen && (
        <div className="sidebar-overlay" onClick={() => setMobileSidebarOpen(false)} />
      )}

      <Sidebar
        user={user}
        usage={usage}
        projects={projects}
        currentProjectId={currentProjectId}
        onSelectProject={handleSelectProject}
        onNewProject={handleNewProject}
        onDeleteProject={handleDeleteProject}
        onRenameProject={handleRenameProject}
        onViewAdmin={() => navigate("/admin")}
        onOpenSettings={() => { setSettingsSection("profile"); navigate("/settings"); }}
        workspaces={workspaces}
        currentWorkspaceId={currentWorkspaceId}
        onSwitchWorkspace={switchWorkspace}
        onCreateWorkspace={createWorkspace}
        onManageWorkspaces={() => { setSettingsSection("workspaces"); navigate("/settings"); }}
        onOpenFeedback={() => openFeedback("bug")}
        feedbackUnread={feedbackUnread}
        onOpenMyReports={() => { setSettingsSection("reports"); navigate("/settings"); }}
        onOpenAbout={() => openDeck("developer")}
        onOpenTour={() => { setMobileSidebarOpen(false); setTour("first"); }}
        onLogout={handleLogout}
        colorMode={colorMode}
        setColorMode={setColorMode}
        mobileOpen={mobileSidebarOpen}
        onCloseSidebar={() => setMobileSidebarOpen(false)}
        isCollapsed={isSidebarCollapsed || focusMode}
        onCollapse={() => setIsSidebarCollapsed(true)}
        onExpand={(opts) => { setFocusMode(false); setIsSidebarCollapsed(false); if (opts?.search) setSearchSignal((n) => n + 1); }}
        searchSignal={searchSignal}
        onConvertGuest={() => setIsConvertModalOpen(true)}
      />

      <div className={`chat-area ${mobileActiveView === "chat" ? "active-view" : ""}`}>
        <div className="chat-header">
          <div className="chat-header-left">
            <button
              className="hamburger-btn"
              onClick={() => {
                if (window.innerWidth <= 768) {
                  setMobileSidebarOpen(true);
                } else {
                  setIsSidebarCollapsed(false);
                }
              }}
              title="Open Menu"
            >
              <svg viewBox="0 0 24 24">
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <input
              className="project-name-input"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              onBlur={handleSaveProjectName}
              onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
              placeholder="New Project"
              disabled={!currentProjectId}
            />
          </div>
          <div className="chat-header-right" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {panelHidden && (
              <button type="button" className="show-design-pill" onClick={() => setPanelHidden(false)}
                data-tip="Show documents · Ctrl ." aria-label="Show the documents panel">
                <Icon name="panelShow" size={16} />
                {currentArtifacts ? `Show design · ${TAB_ORDER.filter((t) => hasTab(currentArtifacts, t)).length} docs` : "Show panel"}
              </button>
            )}
            <ThemeToggle colorMode={colorMode} onToggle={() => setColorMode(colorMode === "dark" ? "light" : "dark")} className="chat-theme-toggle" />
            {currentProjectId && (
              <button
                className="share-btn"
                onClick={() => setIsShareModalOpen(true)}
              >
                Share
              </button>
            )}
            <span className={`status-chip ${isSaved ? "saved" : "unsaved"}`}>
              {isSaved ? "Saved" : "Unsaved"}
            </span>
          </div>
        </div>

        {user?.role === "user" && user.email_verified === false && (
          <div className="verify-banner" role="status">
            <span>
              <strong>Verify your email.</strong> Unverified accounts can create only a few projects
              and may be deleted after 30 days.
            </span>
            <button className="verify-banner-btn" onClick={() => setVerifyModal({ justSignedUp: false })}>
              Verify now
            </button>
          </div>
        )}

        <div className="messages">
          {messages.length === 0 ? (
            <div className="welcome-state blueprint">
              <span className="mono-label">Design engine · ready</span>
              <div className="logo-animated" style={{ margin: "8px 0 12px" }}>
                <Logo size={48} animate="intro" />
              </div>
              <h2>ArchFlow System Design Workspace</h2>
              <p className="welcome-subtitle">
                Describe your product and get industry-standard SRS, UML and data-flow diagrams, the database
                and the architecture, all from one design model.
              </p>

              <div className="guidelines-container">
                <div className="guideline-card dos-card">
                  <div className="guideline-card-header">
                    <span className="icon">✓</span>
                    <h3>What to write</h3>
                  </div>
                  <ul>
                    {[
                      ["Describe your product", "E-commerce platform with Stripe payments, a shopping cart and order tracking"],
                      ["Ask for an architecture", "A real-time chat service using WebSockets and Redis"],
                      ["Ask for a change", "Add an order_status enum and a coupon table to the SQL schema"],
                    ].map(([title, example]) => (
                      <li key={title}>
                        <strong>{title}</strong>
                        <button type="button" className="example-code" onClick={() => { handleUseSuggestion(example); textareaRef.current?.focus(); }}
                          title="Use this example">“{example}”</button>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="guideline-card donts-card">
                  <div className="guideline-card-header">
                    <span className="icon">✕</span>
                    <h3>What to avoid</h3>
                  </div>
                  <ul>
                    <li>
                      <strong>Plain greetings</strong>"hi", "hello" or "hey" gives the engine nothing to design. Describe a software system instead.
                    </li>
                    <li>
                      <strong>Unrelated questions</strong>Keep it to software design and architecture. General chat isn't answered here.
                    </li>
                  </ul>
                </div>
              </div>

              <span className="mono-label suggestions-kicker">Or start from a template</span>
              <div className="suggestion-grid">
                {TEMPLATES.map((t) => (
                  <button type="button" key={t.title} className="suggestion" onClick={() => handleUseSuggestion(t.prompt)}>
                    <TemplateThumb kind={t.thumb} />
                    <strong>{t.title}</strong>{t.text}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`msg ${m.role} ${m.intent ? `intent-${m.intent}` : ""}`}>
                <div className="msg-avatar">
                  {m.role === "user" ? (user?.email ? user.email[0].toUpperCase() : "U") : "✦"}
                </div>
                <div className="msg-bubble">
                  {m.role === "assistant" ? <ChatText text={m.text} /> : (
                    <div>
                      {m.text.split("\n").map((line, i) => (
                        <span key={i}>
                          {line}
                          {i < m.text.split("\n").length - 1 && <br />}
                        </span>
                      ))}
                    </div>
                  )}
                  {m.suggestions?.length > 0 && m.id === lastAssistantId && (
                    <div className="chat-suggestions">
                      {m.suggestions.map((s, i) => (
                        <button key={i} className="chat-suggestion" disabled={loading || chatThinking}
                          onClick={() => triggerGenerate(s)}>{s}</button>
                      ))}
                    </div>
                  )}
                  {m.diff && (
                    <div className="diff-chips" aria-label="What changed">
                      <span className="diff-title">What changed</span>
                      {m.diff.added.map((n) => <span key={`a-${n}`} className="diff-chip add">+ {n}</span>)}
                      {m.diff.removed.map((n) => <span key={`r-${n}`} className="diff-chip del">− {n}</span>)}
                      {m.diff.more > 0 && <span className="diff-chip">+{m.diff.more} more</span>}
                      {m.diff.docs.map((d) => (
                        <button key={`d-${d.tab}`} type="button" className="diff-chip doc" title={`Open the updated ${d.label}`}
                          onClick={() => { setActiveTab(d.tab); setMobileActiveView("artifacts"); }}>~ {d.label}</button>
                      ))}
                    </div>
                  )}
                  {m.withChips && currentArtifacts && (
                    <div className="artifact-chips">
                      {[
                        ["srs", "📄 SRS"], ["architecture", "🏗 Architecture"],
                        [["erd", "class", "usecase", "sequence", "activity", "flowchart", "dfd"].find((t) => hasTab(currentArtifacts, t)), "◈ Diagrams"],
                        ["sql", "🗄️ SQL Schema"],
                      ].filter(([tab]) => tab && hasTab(currentArtifacts, tab)).map(([tab, label]) => (
                        <div key={label} className="artifact-chip" onClick={() => { setActiveTab(tab); setMobileActiveView("artifacts"); }}>
                          <span className="artifact-chip-dot"></span>{label}
                        </div>
                      ))}
                      {m.undoToVersion && (
                        <div className="artifact-chip" onClick={() => handleUndo(m.undoToVersion)} title={`Restore version ${m.undoToVersion}`}>
                          ↶ Undo this change
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          {chatThinking && (
            <div className="msg assistant">
              <div className="msg-avatar">✦</div>
              <div className="msg-bubble chat-typing" aria-label="The assistant is typing">
                <span></span><span></span><span></span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="chat-input-wrap" style={{ paddingTop: 0 }}>
          {!currentProjectId && (
            <GenerateOptions value={genOptions} onChange={setGenOptions} disabled={loading} />
          )}
          <div className="chat-input-box">
            <textarea
              ref={textareaRef}
              className="chat-textarea"
              placeholder={currentProjectId ? "Ask about your design, or request a change…" : "Describe the system you want to design, or ask a design question…"}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  triggerGenerate();
                }
              }}
              rows={1}
              disabled={loading}
            />
            <button className="send-btn" onClick={triggerGenerate} disabled={loading || chatThinking || !inputText.trim()}>
              <svg viewBox="0 0 24 24">
                <line x1="22" y1="2" x2="11" y2="13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
            </button>
          </div>
          {user?.role === "guest" ? (
            <div className="usage-meter guest">
              You're looking around as a guest.{" "}
              <button type="button" className="usage-signup" onClick={() => setIsConvertModalOpen(true)}>Create a free account</button>
              {" "}to generate designs.
            </div>
          ) : usage && usage.ai_limit != null && (
            <div className={`usage-meter ${usage.ai_limit - usage.ai_used <= 1 ? "low" : ""}`}>
              {Math.max(usage.ai_limit - usage.ai_used, 0)} of {usage.ai_limit} AI requests left today
            </div>
          )}
        </div>
      </div>

      {/* ── Resize Handle (desktop only) ── */}
      <div
        className="panel-resize-handle"
        onMouseDown={startResize}
        title="Drag to resize"
      />

      <div
        ref={panelRef}
        className={`artifacts-panel ${mobileActiveView === "artifacts" ? "active-view" : ""}`}
        style={{ width: panelWidth, minWidth: panelWidth, maxWidth: panelWidth }}
      >
        <div className="artifacts-header">
          <div className="artifacts-header-left" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              className="hamburger-btn mobile-only-hamburger"
              onClick={() => setMobileSidebarOpen(true)}
              title="Open Menu"
            >
              <svg viewBox="0 0 24 24">
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <span className="artifacts-header-title">{focusMode ? "Focus · " : ""}Artifacts</span>
          </div>
          <div className="artifacts-header-actions" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ThemeToggle colorMode={colorMode} onToggle={() => setColorMode(colorMode === "dark" ? "light" : "dark")} />
            {currentArtifacts && (
              <>
                {!isSaved && (
                  <button className="action-btn" onClick={handleSaveProjectChanges} title="Save changes to database" style={{ background: 'var(--accent)', color: '#fff', border: 'none' }}>
                    💾 Save
                  </button>
                )}
                <button className="action-btn" onClick={handleCopyArtifact} title="Copy current tab content">
                  <svg viewBox="0 0 24 24">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                  Copy
                </button>
                {/* Download current tab (SRS → PDF, others → text file) */}
                <button className="action-btn" onClick={handleDownloadArtifact} title={activeTab === 'srs' ? 'Download the SRS as a Word document' : 'Download this diagram/file'}>
                  <svg viewBox="0 0 24 24">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                  {activeTab === 'srs' ? 'SRS .docx' : 'Download'}
                </button>
                {/* Whole design document: Word / PDF / HTML */}
                <div className="export-menu">
                  <button className="action-btn export-btn" onClick={() => setExportOpen((o) => !o)} disabled={exporting}
                    aria-haspopup="menu" aria-expanded={exportOpen} title="Download the full design document">
                    {exporting ? "Preparing…" : "📄 Export ▾"}
                  </button>
                  {exportOpen && (
                    <div className="export-dropdown" role="menu">
                      <div className="export-dropdown-title">Full design document</div>
                      {FORMATS.map((f) => (
                        <button key={f.id} role="menuitem" className="export-item" onClick={() => handleExport(f.id)}>
                          <span className="export-item-label">{f.label}{f.id === "docx" && <span className="export-badge">Recommended</span>}</span>
                          <span className="export-item-hint">{f.hint}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
            {loading && <span className="spin" />}
            <span className="panel-ctrl-sep" aria-hidden="true" />
            <button type="button" className="panel-ctrl" onClick={() => { setFocusMode((f) => !f); setPanelHidden(false); }}
              aria-pressed={focusMode} aria-label={focusMode ? "Leave focus mode" : "Focus on the documents"}
              data-tip={focusMode ? "Leave focus · Esc" : "Focus mode"}>
              <Icon name={focusMode ? "minimize" : "maximize"} size={16} />
            </button>
            {!focusMode && (
              <button type="button" className="panel-ctrl" onClick={() => setPanelHidden(true)}
                aria-label="Hide the documents panel" data-tip="Hide panel · Ctrl .">
                <Icon name="panelHide" size={16} />
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <ArtifactLoading />
        ) : !currentArtifacts ? (
          <div className="artifact-empty">
            <div className="logo-animated" style={{ marginBottom: "14px" }}>
              <Logo size={52} animate="intro" />
            </div>
            <h3>No Artifacts Yet</h3>
            <p>Artifacts will appear here after you send a message.</p>
          </div>
        ) : (
          <div className={`artifact-body doc-nav-${docNav}`}>
            <div className="tab-bar" role="tablist" aria-label="Documents" aria-orientation={docNav === "side" ? "vertical" : "horizontal"}>
              {[
                ["srs", "SRS"], ["architecture", "Architecture"], ["erd", "ERD"], ["class", "Class"],
                ["usecase", "Use Case"], ["sequence", "Sequence"], ["activity", "Activity"],
                ["flowchart", "Flowchart"], ["dfd", "DFD"], ["sql", "SQL"],
              ].filter(([tab]) => hasTab(currentArtifacts, tab)).map(([tab, label]) => (
                <button key={tab} role="tab" aria-selected={activeTab === tab} className={`tab-btn ${activeTab === tab ? "active" : ''}`} onClick={() => setActiveTab(tab)}>{label}</button>
              ))}
            </div>
            <div className="artifact-view">
            {activeTab === "dfd" && dfdLevels(currentArtifacts).length > 1 && (
              <div className="dfd-levels" role="tablist" aria-label="DFD level">
                {dfdLevels(currentArtifacts).map((l) => (
                  <button key={l} role="tab" aria-selected={dfdLevel === l} className={dfdLevel === l ? "active" : ""} onClick={() => setDfdLevel(l)}>
                    Level {l}{l === 0 ? " · Context" : ""}
                  </button>
                ))}
              </div>
            )}

            {/* Diagram tabs: no padding — dv-root fills the full height */}
            {(activeTab === "architecture" || activeTab === "erd" || activeTab === "class" || activeTab === "sequence" || activeTab === "flowchart" || activeTab === "usecase" || activeTab === "activity" || activeTab === "dfd") && (
              <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
                {activeTab === "architecture" && <DiagramView code={currentArtifacts.architecture_mermaid} title="System Architecture (HLD)" onUpdateCode={(c) => updateLocalArtifact('architecture_mermaid', c)} />}
                {activeTab === "erd" && <DiagramView code={currentArtifacts.erd_mermaid} title="Entity Relationship Diagram" onUpdateCode={(c) => updateLocalArtifact('erd_mermaid', c)} />}
                {activeTab === "class" && <DiagramView code={currentArtifacts.class_diagram_mermaid} title="Class Diagram" onUpdateCode={(c) => updateLocalArtifact('class_diagram_mermaid', c)} />}
                {activeTab === "sequence" && <DiagramView code={currentArtifacts.sequence_diagram_mermaid} title="Sequence Diagram" onUpdateCode={(c) => updateLocalArtifact('sequence_diagram_mermaid', c)} />}
                {activeTab === "flowchart" && <DiagramView code={currentArtifacts.flowchart_mermaid} title="System Flowchart" onUpdateCode={(c) => updateLocalArtifact('flowchart_mermaid', c)} />}
                {activeTab === "usecase" && <DiagramView code={currentArtifacts.use_case_diagram_mermaid} title="Use Case Diagram" onUpdateCode={(c) => updateLocalArtifact('use_case_diagram_mermaid', c)} />}
                {activeTab === "activity" && <DiagramView code={currentArtifacts.activity_diagram_mermaid} title="Activity Diagram" onUpdateCode={(c) => updateLocalArtifact('activity_diagram_mermaid', c)} />}
                {activeTab === "dfd" && currentArtifacts[DFD_KEYS[dfdLevel]] && (
                  <DiagramView key={`dfd-${dfdLevel}`} code={currentArtifacts[DFD_KEYS[dfdLevel]]}
                    title={`Data Flow Diagram — Level ${dfdLevel}${dfdLevel === 0 ? " (Context)" : ""}`}
                    onUpdateCode={(c) => updateLocalArtifact(DFD_KEYS[dfdLevel], c)} />
                )}
              </div>
            )}

            {/* SRS & SQL: standard scrollable padded container */}
            {(activeTab === "srs" || activeTab === "sql") && (
              <div style={{ flex: 1, overflowY: "auto", padding: "20px" }}>
                {activeTab === "srs" && <SRSView srs={currentArtifacts.srs} />}
                {activeTab === "sql" && <SQLView sql={currentArtifacts.sql_schema} />}
              </div>
            )}
            </div>
          </div>
        )}
      </div>

      <ShareModal
        projectId={currentProjectId}
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        token={token}
        onToast={showToast}
      />

      {verifyModal && user && (
        <VerifyEmailModal
          email={user.email}
          justSignedUp={verifyModal.justSignedUp}
          onClose={() => setVerifyModal(null)}
          onVerified={handleEmailVerified}
        />
      )}

      {isConvertModalOpen && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && setIsConvertModalOpen(false)}>
          <div className="modal-box">
            <div className="modal-header">
              <h3>Create your free account</h3>
              <button className="modal-close" onClick={() => setIsConvertModalOpen(false)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '13px', color: 'var(--text-sec)', marginBottom: '15px' }}>
                Generating designs needs a free account. Continue with Google, or enter your email and a password. What you typed is kept.
              </p>
              <GoogleButton
                colorMode={colorMode}
                text="signup_with"
                onSuccess={(access, me, refresh, opts) => {
                  setIsConvertModalOpen(false);
                  setConvertError("");
                  handleAuthSuccess(access, me, refresh, { ...opts, goTo: window.location.pathname });
                }}
                onError={setConvertError}
              />
              <div className="modal-or google-or">or with email</div>
              <form onSubmit={handleConvertGuestSubmit}>
                <div className="auth-input-group" style={{ marginBottom: '12px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label className="auth-input-label" style={{ fontSize: '12px', color: 'var(--text-main)' }} htmlFor="convert-email">Email</label>
                  <input
                    id="convert-email"
                    type="email"
                    placeholder="you@example.com"
                    className="auth-custom-input"
                    value={convertEmail}
                    onChange={(e) => setConvertEmail(e.target.value)}
                    disabled={convertLoading}
                    style={{ background: 'var(--bg-sec)', border: '1px solid var(--border)', borderRadius: '6px', padding: '8px 12px', color: 'var(--text-main)' }}
                    required
                  />
                </div>
                <div className="auth-input-group" style={{ marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label className="auth-input-label" style={{ fontSize: '12px', color: 'var(--text-main)' }} htmlFor="convert-password">Password</label>
                  <PasswordInput
                    id="convert-password"
                   
                    placeholder="••••••••"
                    className="auth-custom-input"
                    value={convertPassword}
                    onChange={(e) => setConvertPassword(e.target.value)}
                    disabled={convertLoading}
                    minLength={8}
                    style={{ background: 'var(--bg-sec)', border: '1px solid var(--border)', borderRadius: '6px', padding: '8px 12px', color: 'var(--text-main)' }}
                    required
                  />
                </div>
                {convertError && (
                  <div className="auth-error-msg" role="alert" style={{ marginBottom: '12px', color: '#ff4f6a', fontSize: '12px' }}>
                    {convertError}
                  </div>
                )}
                <button
                  type="submit"
                  className="auth-submit-pill-btn"
                  style={{ width: '100%', padding: '10px', background: 'var(--accent)', border: 'none', borderRadius: '6px', color: '#fff', fontWeight: 'bold', cursor: 'pointer' }}
                  disabled={convertLoading}
                >
                  {convertLoading ? "Upgrading..." : "Create account"}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <div className="mobile-bottom-nav">
        <button
          className={`mobile-bottom-tab ${mobileActiveView === 'chat' ? 'active' : ''}`}
          onClick={() => setMobileActiveView('chat')}
        >
          <svg viewBox="0 0 24 24" className="mobile-bottom-icon">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <span className="mobile-bottom-label">Chat</span>
        </button>
        <button
          className={`mobile-bottom-tab ${mobileActiveView === 'artifacts' ? 'active' : ''}`}
          onClick={() => setMobileActiveView('artifacts')}
        >
          <svg viewBox="0 0 24 24" className="mobile-bottom-icon">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
          </svg>
          <span className="mobile-bottom-label">Docs</span>
        </button>
      </div>

      {tour && (
        tour === "first" ? (
          <ProductTour key="first" steps={FIRST_TOUR} onClose={closeTour}
            onAction={(id) => id === "example" && setInputText((t) => t.trim() ? t : TOUR_EXAMPLE)}
            finishLabel={user?.role === "guest" ? "Create a free account" : "Write my first idea"}
            onFinish={finishFirstTour} />
        ) : (
          <ProductTour key="tips" steps={DESIGN_TIPS} onClose={closeTour} finishLabel="Got it" />
        )
      )}
      {overlays()}
    </div>
  );
}

export default App;
