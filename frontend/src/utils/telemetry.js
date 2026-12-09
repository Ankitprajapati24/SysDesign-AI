// Breadcrumbs + automatic error reporting.
//
// Breadcrumbs: the last few things that happened (pages, clicks, API calls,
// errors), so a report shows how the user got to the problem.
// Automatic reports: uncaught browser errors are sent to the admin Feedback
// inbox on their own; the server groups repeats into one report.
//
// Privacy: no typed text, passwords or request bodies are recorded — only
// button labels, page paths and API paths with their status codes.
import { API_BASE } from '../config';

const MAX_CRUMBS = 30;
const MAX_AUTO_REPORTS = 5; // per page load
const crumbs = [];
const sentErrors = new Set();
let autoReports = 0;
let lastError = null;
let getToken = () => null;

export const APP_VERSION = process.env.REACT_APP_VERSION || '0.1.0';

export function addCrumb(type, msg) {
  crumbs.push({ t: new Date().toISOString(), type, msg: String(msg).slice(0, 300) });
  if (crumbs.length > MAX_CRUMBS) crumbs.shift();
}

// Remembers the last error the user saw, so "Report" can include it.
export function noteError(message, details) {
  lastError = { message: String(message).slice(0, 2000), details: details ? String(details).slice(0, 8000) : undefined };
  addCrumb('error', message);
}

export function getLastError() {
  return lastError;
}

function lastAction() {
  for (let i = crumbs.length - 1; i >= 0; i -= 1) {
    if (crumbs[i].type === 'click' || crumbs[i].type === 'nav') return `${crumbs[i].type}: ${crumbs[i].msg}`;
  }
  return undefined;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

// Diagnostic context sent with every report.
export function collectContext(extra = {}) {
  const now = new Date();
  let timezone;
  try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { timezone = undefined; }
  return {
    page: window.location.pathname,
    action: lastAction(),
    breadcrumbs: crumbs.slice(-MAX_CRUMBS),
    timezone,
    client_time: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`,
    screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
    app_version: APP_VERSION,
    ...extra,
  };
}

export async function sendReport(body) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/api/feedback`, { method: 'POST', headers, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = Array.isArray(data.errors) ? data.errors.map((e) => e.msg?.replace(/^Value error, /, '')).join(' ') : data.detail;
    throw new Error(detail || 'Could not send the report. Please try again.');
  }
  return data;
}

// A user report with a voice note and/or screenshot: sent as a multipart form
// (the browser sets the Content-Type boundary itself).
export async function sendReportWithFiles(body, { voice, voiceSeconds, screenshot } = {}) {
  const form = new FormData();
  form.append('payload', JSON.stringify(body));
  if (voice) {
    form.append('voice', voice, 'voice-note');
    if (voiceSeconds != null) form.append('voice_seconds', String(Math.round(voiceSeconds)));
  }
  if (screenshot) form.append('screenshot', screenshot, screenshot.name || 'screenshot');
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/api/feedback/with-files`, { method: 'POST', headers, body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || 'Could not send the report. Please try again.');
  return data;
}

function autoReport(message, details) {
  const key = String(message).slice(0, 200);
  if (!message || sentErrors.has(key) || autoReports >= MAX_AUTO_REPORTS) return;
  // Errors from browser extensions and cross-origin scripts say nothing useful.
  if (key === 'Script error.' || /extension:\/\//.test(String(details || ''))) return;
  sentErrors.add(key);
  autoReports += 1;
  sendReport({
    source: 'auto',
    kind: 'error',
    context: collectContext({ error_message: key, error_details: details ? String(details).slice(0, 8000) : undefined }),
  }).catch(() => { /* reporting must never cause another error */ });
}

// Call once at startup.
export function installTelemetry({ tokenGetter }) {
  if (tokenGetter) getToken = tokenGetter;
  if (window.__arcflowTelemetry) return;
  window.__arcflowTelemetry = true;

  window.addEventListener('error', (e) => {
    noteError(e.message, e.error?.stack);
    autoReport(e.message, e.error?.stack || `${e.filename}:${e.lineno}:${e.colno}`);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason;
    const message = reason?.message || String(reason);
    noteError(message, reason?.stack);
    autoReport(`Unhandled promise rejection: ${message}`, reason?.stack);
  });
  // Clicks on buttons and links: record their visible label only.
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('button, a, [role="button"], [role="tab"], [role="option"]');
    if (!el) return;
    const label = (el.getAttribute('aria-label') || el.textContent || el.title || '').trim().replace(/\s+/g, ' ');
    if (label) addCrumb('click', label.slice(0, 80));
  }, true);
}

export function reportCrash(error, componentStack) {
  noteError(error?.message || String(error), `${error?.stack || ''}\n${componentStack || ''}`);
  autoReport(`App crashed: ${error?.message || error}`, `${error?.stack || ''}\n${componentStack || ''}`);
}
