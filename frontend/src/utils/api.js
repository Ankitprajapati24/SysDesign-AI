import { addCrumb } from "./telemetry";
// Session handling shared by the whole app.
//
// Access tokens live 30 minutes. apiFetch() always sends the newest token and,
// when the server answers 401, renews it once with the refresh token and
// retries, so users are not thrown out mid-session. If renewal fails the
// session has really ended and the app is told to show the login page.
import { API_BASE } from "../config";

const ACCESS_KEY = "archflow_access_token";
const REFRESH_KEY = "archflow_refresh_token";

let onExpired = () => {};
let onRenewed = () => {};
let renewing = null;

export const session = {
  access: () => localStorage.getItem(ACCESS_KEY) || "",
  refresh: () => localStorage.getItem(REFRESH_KEY) || "",
  save(access, refresh) {
    if (access) localStorage.setItem(ACCESS_KEY, access);
    if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
  },
  clear() {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

export function onSessionEvents({ expired, renewed }) {
  onExpired = expired || (() => {});
  onRenewed = renewed || (() => {});
}

// One renewal at a time, even if several requests fail together.
export function renewSession() {
  if (!renewing) {
    renewing = (async () => {
      const refresh = session.refresh();
      if (!refresh) return false;
      try {
        const res = await fetch(`${API_BASE}/api/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: refresh }),
        });
        if (!res.ok) return false;
        const d = await res.json();
        if (!d.access_token) return false;
        session.save(d.access_token, d.refresh_token);
        onRenewed(d.access_token);
        return true;
      } catch {
        return false;
      } finally {
        renewing = null;
      }
    })();
  }
  return renewing;
}

function withToken(options) {
  const headers = new Headers(options.headers || {});
  const access = session.access();
  if (access) headers.set("Authorization", `Bearer ${access}`);
  return { ...options, headers };
}

function apiCrumb(url, options, status) {
  let path = url;
  try { path = new URL(url, window.location.origin).pathname; } catch { /* keep url */ }
  addCrumb("api", `${(options.method || "GET").toUpperCase()} ${path} → ${status}`);
}

export async function apiFetch(url, options = {}) {
  let res;
  try {
    res = await fetch(url, withToken(options));
    if (res.status === 401) {
      if (await renewSession()) {
        res = await fetch(url, withToken(options));
      }
      if (res.status === 401) onExpired();
    }
  } catch (err) {
    apiCrumb(url, options, "network error");
    throw err;
  }
  apiCrumb(url, options, res.status);
  return res;
}
