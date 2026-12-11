import { useEffect, useRef, useState } from 'react';
import { API_BASE, GOOGLE_CLIENT_ID } from '../config';

// "Continue with Google" using Google Identity Services (GIS).
// Google draws its own button (required by Google's branding rules). When the
// person picks an account, Google gives us an ID token (a signed JWT), which the
// backend checks before signing them in. The Client ID is built into the app
// (config.js), so the button shows immediately; the backend checks tokens
// against its own GOOGLE_CLIENT_ID.
const GIS_SRC = 'https://accounts.google.com/gsi/client';
let gisPromise = null;
let configPromise = null;

function loadGis() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gisPromise) {
    gisPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = GIS_SRC;
      s.async = true;
      s.onload = resolve;
      s.onerror = () => { gisPromise = null; reject(new Error('Could not load Google sign-in')); };
      document.head.appendChild(s);
    });
  }
  return gisPromise;
}

// Starts downloading Google's script early (call when the sign-in page or landing page
// opens), so the button is ready by the time someone clicks it.
export function warmUpGoogle() {
  if (GOOGLE_CLIENT_ID && GOOGLE_CLIENT_ID !== 'off') loadGis().catch(() => {});
}

function loadClientId() {
  if (GOOGLE_CLIENT_ID) return Promise.resolve(GOOGLE_CLIENT_ID === 'off' ? null : GOOGLE_CLIENT_ID);
  if (!configPromise) {
    configPromise = fetch(`${API_BASE}/api/auth/google/config`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) => d.client_id || null)
      .catch(() => { configPromise = null; return null; });
  }
  return configPromise;
}

const LABELS = { continue_with: 'Continue with Google', signin_with: 'Sign in with Google', signup_with: 'Sign up with Google' };

// Google's "G" mark, exactly as in Google's sign-in branding kit (four official colours).
const GoogleG = () => (
  <svg className="gbtn-g" viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

// What people see is our button drawn to Google's branding guidelines (light: white with a
// grey border; dark: #131314 with a grey border; the G without a white circle). Google's own
// button (Google Identity Services) sits exactly on top of it, invisible, so the click still goes
// to Google: same secure popup and ID token as before, no client secret needed.
// onSuccess(accessToken, user, refreshToken, { justSignedUp })
export default function GoogleButton({ onSuccess, onError, colorMode = 'light', text = 'continue_with', size = 'normal' }) {
  const box = useRef(null);
  const handlers = useRef({ onSuccess, onError });
  handlers.current = { onSuccess, onError };
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    const handleCredential = async ({ credential }) => {
      setBusy(true);
      try {
        const res = await fetch(`${API_BASE}/api/auth/google`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ credential }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.detail || 'Google sign-in failed. Please try again.');
        const me = await fetch(`${API_BASE}/api/auth/me`, { headers: { Authorization: `Bearer ${data.access_token}` } });
        const user = await me.json();
        if (!me.ok) throw new Error('Google sign-in failed. Please try again.');
        handlers.current.onSuccess(data.access_token, user, data.refresh_token, { justSignedUp: !!data.new_account });
      } catch (e) {
        handlers.current.onError?.(e.message);
      } finally {
        if (alive) setBusy(false);
      }
    };

    (async () => {
      const clientId = await loadClientId();
      if (!clientId || !alive) return;
      try { await loadGis(); } catch (e) { if (alive) setFailed(true); return; } // blocked or offline
      if (!alive || !box.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: handleCredential,
        ux_mode: 'popup',
        context: 'signin',
        itp_support: true,
      });
      window.google.accounts.id.renderButton(box.current, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text,
        shape: 'pill',
        logo_alignment: 'center',
        width: Math.min(400, box.current.offsetWidth || 320),
      });
      setReady(true);
    })();
    return () => { alive = false; };
  }, [text]);

  if (GOOGLE_CLIENT_ID === 'off' || failed) return null;
  // The button is drawn at once; Google's real button is placed over it as soon as
  // Google's script has loaded (usually well under a second).
  return (
    <div className={`google-btn-wrap ${ready ? 'ready' : 'loading'} ${busy ? 'busy' : ''}`} aria-busy={busy || !ready}>
      <div className={`gbtn gbtn--${colorMode === 'dark' ? 'dark' : 'light'} ${size === 'big' ? 'gbtn--big' : ''}`}>
        <div className="gbtn-face" aria-hidden="true">
          <GoogleG />
          <span>{busy ? 'Signing in…' : LABELS[text] || LABELS.continue_with}</span>
        </div>
        <div ref={box} className="google-btn gbtn-hit" />
      </div>
    </div>
  );
}
