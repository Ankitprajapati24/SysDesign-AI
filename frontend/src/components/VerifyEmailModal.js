import { useEffect, useState } from 'react';
import { API_BASE } from '../config';
import { apiFetch } from '../utils/api';

// "Verify later" popup: explains why to verify, sends a 6-digit code,
// and confirms it. The user can always close it and verify later.
export default function VerifyEmailModal({ email, justSignedUp, projectLimit, fullProjectLimit, onClose, onVerified }) {
  const [step, setStep] = useState('intro'); // intro -> code -> done
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const post = async (path, body) => {
    const res = await apiFetch(`${API_BASE}/api/auth/verify-email/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(typeof data.detail === 'string' ? data.detail : 'Something went wrong. Please try again.');
      err.retryAfter = Number(res.headers.get('Retry-After')) || 0;
      throw err;
    }
    return data;
  };

  const sendCode = async () => {
    setError('');
    setLoading(true);
    try {
      const data = await post('send');
      setNotice(data.message);
      setResendIn(data.resend_after || 60);
      setCode('');
      setStep('code');
    } catch (err) {
      if (err.retryAfter) {
        setResendIn(err.retryAfter);
        setStep('code'); // a code was already sent recently
      }
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const confirm = async (e) => {
    e.preventDefault();
    const digits = code.replace(/\D/g, '');
    if (digits.length !== 6) {
      setError('Enter the 6-digit code from the email');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await post('confirm', { code: digits });
      setStep('done');
      onVerified();
    } catch (err) {
      setError(err.message);
      setCode('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-box verify-modal" role="dialog" aria-modal="true" aria-labelledby="verify-title">
        <div className="modal-header">
          <h3 id="verify-title">{step === 'done' ? 'Email verified' : 'Verify your email'}</h3>
          <button className="modal-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        {step === 'intro' && (
          <>
            <p className="verify-text">
              {justSignedUp ? 'Welcome to ArcFlow! ' : ''}
              Please confirm <strong>{email}</strong> is your email. It takes 30 seconds.
            </p>
            <ul className="verify-list">
              <li>Unverified accounts can create only <strong>{projectLimit} projects</strong> (verified: {fullProjectLimit}).</li>
              <li>Unverified accounts may be <strong>deleted after 30 days</strong>, and you could lose your work.</li>
              <li>A verified email is how you get back in if you forget your password.</li>
            </ul>
            {error && <div className="auth-error-msg" role="alert">{error}</div>}
            <div className="verify-actions">
              <button className="verify-later-btn" onClick={onClose} disabled={loading}>Later</button>
              <button className="auth-submit-pill-btn verify-primary" onClick={sendCode} disabled={loading}>
                {loading ? 'Sending...' : 'Send code →'}
              </button>
            </div>
          </>
        )}

        {step === 'code' && (
          <form onSubmit={confirm} noValidate>
            {notice && <div className="auth-notice-msg" role="status">{notice}</div>}
            <label className="auth-input-label" htmlFor="verify-code">6-digit code</label>
            <input id="verify-code" type="text" inputMode="numeric" placeholder="123 456"
              className="auth-custom-input auth-code-input" value={code}
              onChange={(e) => { setCode(e.target.value.replace(/[^\d ]/g, '').slice(0, 7)); setError(''); }}
              disabled={loading} autoComplete="one-time-code" autoFocus />
            {error && <div className="auth-error-msg" role="alert">{error}</div>}
            <button type="submit" className="auth-submit-pill-btn verify-primary" disabled={loading}>
              {loading ? 'Checking...' : 'Verify email →'}
            </button>
            <p className="auth-resend-row">
              Didn't get it? Check spam, or{' '}
              {resendIn > 0 ? (
                <span>resend in {resendIn}s</span>
              ) : (
                <button type="button" className="auth-switch-link-btn" onClick={sendCode} disabled={loading}>
                  resend code
                </button>
              )}
            </p>
          </form>
        )}

        {step === 'done' && (
          <>
            <p className="verify-text">
              Thanks! <strong>{email}</strong> is verified. You can now create up to {fullProjectLimit} projects.
            </p>
            <div className="verify-actions">
              <button className="auth-submit-pill-btn verify-primary" onClick={onClose}>Continue →</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
