import { useEffect, useRef, useState } from 'react';
import { API_BASE } from '../config';

// "Continue with Google" using Google Identity Services (GIS).
// Google draws its own button (required by Google's branding rules). When the
// person picks an account, Google gives us an ID token (a signed JWT), which the
// backend checks before signing them in. The Client ID comes from the backend
// (/api/auth/google/config), so it is set in one place; when it is not set,
// this renders nothing.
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

function loadClientId() {
  if (!configPromise) {
    configPromise = fetch(`${API_BASE}/api/auth/google/config`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) => d.client_id || null)
      .catch(() => { configPromise = null; return null; });
  }
  return configPromise;
}

// onSuccess(accessToken, user, refreshToken, { justSignedUp })
export default function GoogleButton({ onSuccess, onError, colorMode = 'light', text = 'continue_with' }) {
  const box = useRef(null);
  const handlers = useRef({ onSuccess, onError });
  handlers.current = { onSuccess, onError };
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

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
      try { await loadGis(); } catch (e) { return; } // blocked or offline: just hide the button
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
        theme: colorMode === 'dark' ? 'filled_black' : 'outline',
        size: 'large',
        text,
        shape: 'pill',
        logo_alignment: 'center',
        width: Math.min(400, box.current.offsetWidth || 320),
      });
      setReady(true);
    })();
    return () => { alive = false; };
  }, [colorMode, text]);

  return (
    <div className={`google-btn-wrap ${ready ? 'ready' : ''} ${busy ? 'busy' : ''}`} aria-busy={busy}>
      <div ref={box} className="google-btn" />
    </div>
  );
}
