import { useEffect, useState } from 'react';
import { API_BASE } from '../config';
import Logo from './Logo';
import PasswordInput from './PasswordInput';

export default function Auth({ onAuthSuccess, initialMode = 'login', onModeChange, onGoBack, colorMode, onToggleTheme, onGuestLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState(initialMode);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [guestNameInput, setGuestNameInput] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  // Forgot password is three steps: email -> code -> new password.
  // The server only accepts a new password with the token from a verified code.
  const [step, setStep] = useState('email');
  const [code, setCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resendIn, setResendIn] = useState(0);
  const [notRegistered, setNotRegistered] = useState(false);

  // The URL decides the mode (/login, /signup, /forgot-password, ...).
  useEffect(() => {
    setMode(initialMode);
    setError('');
    setNotice('');
    setPassword('');
    setConfirmPassword('');
    setStep('email');
    setCode('');
    setResetToken('');
    setNotRegistered(false);
  }, [initialMode]);

  // Resend countdown.
  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const switchMode = (next) => {
    setError('');
    setNotice('');
    if (next === 'guest' || !onModeChange) setMode(next);
    else onModeChange(next);
  };

  const postJson = async (path, body, fallback) => {
    const res = await fetch(`${API_BASE}/api/auth/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(formatError(data, fallback));
      err.status = res.status;
      err.retryAfter = Number(res.headers.get('Retry-After')) || 0;
      throw err;
    }
    return data;
  };

  const sendCode = async (e) => {
    if (e) e.preventDefault();
    if (!email) {
      setError('Please enter your email');
      return;
    }
    setError('');
    setNotRegistered(false);
    setLoading(true);
    try {
      const data = await postJson('forgot-password', { email }, 'Could not send the code');
      setNotice(data.message);
      setCode('');
      setResendIn(data.resend_after || 60);
      setStep('code');
    } catch (err) {
      setNotRegistered(err.status === 404);
      if (err.status === 429 && err.retryAfter) setResendIn(err.retryAfter);
      setError(err.message || 'Server connection error');
    } finally {
      setLoading(false);
    }
  };

  const verifyCode = async (e) => {
    e.preventDefault();
    const digits = code.replace(/\D/g, '');
    if (digits.length !== 6) {
      setError('Enter the 6-digit code from the email');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const data = await postJson('verify-reset-code', { email, code: digits }, 'Could not check the code');
      setResetToken(data.reset_token);
      setNotice('');
      setStep('password');
    } catch (err) {
      setError(err.message || 'Server connection error');
      setCode('');
    } finally {
      setLoading(false);
    }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const data = await postJson('reset-password', { reset_token: resetToken, password }, 'Could not reset the password');
      setNotice(data.message);
      setResetToken('');
      setPassword('');
      setConfirmPassword('');
      setStep('done');
    } catch (err) {
      setError(err.message || 'Server connection error');
    } finally {
      setLoading(false);
    }
  };

  const restartReset = () => {
    setStep('email');
    setCode('');
    setResetToken('');
    setError('');
    setNotice('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please fill in all fields');
      return;
    }
    if (mode === 'register' && password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const response = await fetch(`${API_BASE}/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(formatError(data, 'Authentication failed'));
      }

      let authData = data;
      if (mode === 'register') {
        // Auto-login to obtain tokens
        const loginResponse = await fetch(`${API_BASE}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        authData = await loginResponse.json();
        if (!loginResponse.ok) {
          throw new Error(authData.detail || authData.message || 'Auto-login failed');
        }
      }

      if (authData.access_token) {
        const meResponse = await fetch(`${API_BASE}/api/auth/me`, {
          headers: { Authorization: `Bearer ${authData.access_token}` }
        });
        const user = await meResponse.json();
        onAuthSuccess(authData.access_token, user, authData.refresh_token,
          mode === 'register' ? { justSignedUp: true } : undefined);
      } else {
        setError('Unexpected response from server');
      }
    } catch (err) {
      setError(err.message || 'Server connection error');
    } finally {
      setLoading(false);
    }
  };

  const handleGuestSubmit = (e) => {
    e.preventDefault();
    if (!guestNameInput.trim()) {
      setError('Please enter your name');
      return;
    }
    setError('');
    if (onGuestLogin) {
      onGuestLogin(guestNameInput.trim());
    }
  };

  return (
    <div className="auth-container-wrapper">
      {/* ArchFlow Logo top left */}
      <div className="auth-logo-fixed" onClick={() => onGoBack && onGoBack()} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
        <Logo size={28} showBackground={true} />
        <span className="auth-logo-brand">ArchFlow</span>
      </div>

      {/* Theme toggle top right */}
      <div 
        className="auth-theme-toggle-fixed" 
        style={{ 
          position: 'absolute', 
          top: '40px', 
          right: '60px', 
          zIndex: 10, 
        }}
      >
        <div className="mode-toggle">
          <button
            type="button"
            className={`mode-btn ${colorMode === 'dark' ? 'active' : ''}`}
            onClick={() => colorMode !== 'dark' && onToggleTheme()}
            title="Dark mode"
          >
            Dark
          </button>
          <button
            type="button"
            className={`mode-btn ${colorMode === 'light' ? 'active' : ''}`}
            onClick={() => colorMode !== 'light' && onToggleTheme()}
            title="Light mode"
          >
            Light
          </button>
        </div>
      </div>

      <div className="auth-card">
        {/* Left Side: Branding & Features */}
        <div className="auth-card-left">
          <h1 className="auth-brand-headline">
            <span className="gradient-text">AI-powered</span> software engineering workspace
          </h1>

          <div className="auth-feature-list">
            <div className="auth-feature-row">
              <div className="auth-icon-circle">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <div className="auth-feature-info">
                <h3>Generate SRS documents</h3>
                <p>Automatically from natural language.</p>
              </div>
            </div>

            <div className="auth-feature-row">
              <div className="auth-icon-circle">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M12 2v8M12 10H5v12M12 10h7v12M2 22h6M9 22h6M16 22h6" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <div className="auth-feature-info">
                <h3>Generate UML, ER and DFD</h3>
                <p>Diagrams instantly.</p>
              </div>
            </div>

            <div className="auth-feature-row">
              <div className="auth-icon-circle">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" strokeLinecap="round" strokeLinejoin="round"/>
                  <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <div className="auth-feature-info">
                <h3>Export documents and schemas</h3>
                <p>PDF, DOCX, PNG and SQL formats.</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Side: Login/Register Form */}
        <div className="auth-card-right">
          {/* Welcome alert box */}
          <div className="auth-welcome-alert">
            <p>Welcome to <strong>ArchFlow</strong> — your AI-powered software engineering workspace.</p>
          </div>

          {/* Tab Switcher */}
          {(mode === 'login' || mode === 'register') && (
            <div className="auth-mode-tabs" style={{ display: 'flex', borderBottom: '1px solid var(--border2, #21262d)', marginBottom: '20px' }}>
              <button
                type="button"
                style={{
                  flex: 1,
                  padding: '12px 6px',
                  background: 'none',
                  border: 'none',
                  color: mode === 'login' ? 'var(--accent, #2f81f7)' : 'var(--text-sec, #8b949e)',
                  borderBottom: mode === 'login' ? '2px solid var(--accent, #2f81f7)' : '2px solid transparent',
                  fontWeight: mode === 'login' ? '600' : '500',
                  cursor: 'pointer',
                  fontFamily: 'var(--sans)',
                  fontSize: '14px',
                  transition: 'all 0.15s ease'
                }}
                onClick={() => switchMode('login')}
              >
                Sign In
              </button>
              <button
                type="button"
                style={{
                  flex: 1,
                  padding: '12px 6px',
                  background: 'none',
                  border: 'none',
                  color: mode === 'register' ? 'var(--accent, #2f81f7)' : 'var(--text-sec, #8b949e)',
                  borderBottom: mode === 'register' ? '2px solid var(--accent, #2f81f7)' : '2px solid transparent',
                  fontWeight: mode === 'register' ? '600' : '500',
                  cursor: 'pointer',
                  fontFamily: 'var(--sans)',
                  fontSize: '14px',
                  transition: 'all 0.15s ease'
                }}
                onClick={() => switchMode('register')}
              >
                Create Account
              </button>
            </div>
          )}

          {/* Dynamic welcome header */}
          <div style={{ marginBottom: '20px', textAlign: 'center' }}>
            <h2 style={{ fontSize: '18px', fontWeight: '700', color: 'var(--text-main, #c9d1d9)', margin: '0 0 6px 0' }}>
              {{ guest: 'Continue as Guest', login: 'Welcome Back', register: 'Get Started Free',
                 forgot: { email: 'Forgot your password?', code: 'Check your email',
                           password: 'Choose a new password', done: 'Password changed' }[step] }[mode]}
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--text-sec, #8b949e)', margin: 0 }}>
              {{
                guest: 'Enter your name to look around ArchFlow. To generate designs, you will need a free account.',
                login: 'Sign in to access your saved architecture designs',
                register: 'Register in seconds to start building software specs',
                forgot: {
                  email: "Enter your account email and we'll send you a 6-digit code.",
                  code: 'Enter the 6-digit code we sent you.',
                  password: 'Code verified. Enter your new password.',
                  done: 'You can now sign in with your new password.',
                }[step],
              }[mode]}
            </p>
          </div>

          {mode === 'forgot' ? (
            <>
              {step === 'done' ? (
                <div className="auth-notice-msg" role="status">{notice}</div>
              ) : step === 'email' ? (
                <form onSubmit={sendCode} noValidate className="auth-form-el">
                  <div className="auth-input-group">
                    <label className="auth-input-label" htmlFor="auth-forgot-email">Email</label>
                    <input id="auth-forgot-email" type="email" placeholder="you@example.com"
                      className="auth-custom-input" value={email}
                      onChange={(e) => { setEmail(e.target.value); setNotRegistered(false); }}
                      disabled={loading} autoComplete="email" autoFocus required />
                  </div>
                  {error && (
                    <div className="auth-error-msg" role="alert">
                      {error}
                      {notRegistered && (
                        <> <button type="button" className="auth-switch-link-btn" onClick={() => switchMode('register')}>
                          Create an account
                        </button></>
                      )}
                    </div>
                  )}
                  <button type="submit" className="auth-submit-pill-btn" disabled={loading || resendIn > 0}>
                    {loading ? 'Sending...' : resendIn > 0 ? `Send code (${resendIn}s)` : 'Send code →'}
                  </button>
                </form>
              ) : step === 'code' ? (
                <form onSubmit={verifyCode} noValidate className="auth-form-el">
                  {notice && <div className="auth-notice-msg" role="status">{notice}</div>}
                  <div className="auth-input-group">
                    <label className="auth-input-label" htmlFor="auth-reset-code">6-digit code</label>
                    <input id="auth-reset-code" type="text" inputMode="numeric" placeholder="123 456"
                      className="auth-custom-input auth-code-input" value={code}
                      onChange={(e) => { setCode(e.target.value.replace(/[^\d ]/g, '').slice(0, 7)); setError(''); }}
                      disabled={loading} autoComplete="one-time-code" autoFocus required />
                  </div>
                  {error && <div className="auth-error-msg" role="alert">{error}</div>}
                  <button type="submit" className="auth-submit-pill-btn" disabled={loading}>
                    {loading ? 'Checking...' : 'Verify code →'}
                  </button>
                  <p className="auth-resend-row">
                    Didn't get it? Check spam, or{' '}
                    {resendIn > 0 ? (
                      <span>resend in {resendIn}s</span>
                    ) : (
                      <button type="button" className="auth-switch-link-btn" disabled={loading} onClick={sendCode}>
                        resend code
                      </button>
                    )}
                  </p>
                </form>
              ) : (
                <form onSubmit={savePassword} noValidate className="auth-form-el">
                  <div className="auth-input-group">
                    <label className="auth-input-label" htmlFor="auth-new-password">New password</label>
                    <PasswordInput id="auth-new-password" placeholder="At least 8 characters"
                      className="auth-custom-input" value={password} onChange={(e) => setPassword(e.target.value)}
                      disabled={loading} autoComplete="new-password" minLength={8} autoFocus required />
                  </div>
                  <div className="auth-input-group">
                    <label className="auth-input-label" htmlFor="auth-confirm-password">Confirm new password</label>
                    <PasswordInput id="auth-confirm-password" placeholder="Repeat the password"
                      className="auth-custom-input" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)}
                      disabled={loading} autoComplete="new-password" required />
                  </div>
                  {error && <div className="auth-error-msg" role="alert">{error}</div>}
                  <button type="submit" className="auth-submit-pill-btn" disabled={loading}>
                    {loading ? 'Saving...' : 'Set new password →'}
                  </button>
                </form>
              )}
              <div className="auth-bottom-switch">
                <p style={{ margin: '4px 0' }}>
                  {(step === 'code' || step === 'password') && (
                    <>
                      <button type="button" className="auth-switch-link-btn" onClick={restartReset}>
                        Use another email
                      </button>{' · '}
                    </>
                  )}
                  <button type="button" className="auth-switch-link-btn" onClick={() => switchMode('login')}>
                    {step === 'done' ? 'Sign in →' : '← Back to Sign In'}
                  </button>
                </p>
              </div>
            </>
          ) : mode !== 'guest' ? (
            <>
              {/* Guest outline button */}
              <button 
                type="button" 
                className="auth-google-btn"
                style={{ 
                  background: 'none', 
                  border: '1px solid var(--border2)', 
                  color: 'var(--text-main)', 
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px'
                }}
                onClick={() => switchMode('guest')}
              >
                <span style={{ fontSize: '15px' }}>👤</span>
                <span>Continue as Guest</span>
              </button>

              <div className="auth-divider">
                <span>OR</span>
              </div>

              {/* Form */}
              <form onSubmit={handleSubmit} noValidate className="auth-form-el">
                <div className="auth-input-group">
                  <label className="auth-input-label" htmlFor="auth-email">Email</label>
                  <input
                    id="auth-email"
                    type="email"
                    placeholder="you@example.com"
                    className="auth-custom-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={loading}
                    autoComplete="email"
                    required
                  />
                </div>

                <div className="auth-input-group">
                  <label className="auth-input-label" htmlFor="auth-password">Password</label>
                  <PasswordInput
                    id="auth-password"
                   
                    placeholder="••••••••"
                    className="auth-custom-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={loading}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    minLength={mode === 'register' ? 8 : undefined}
                    required
                  />
                  {mode === 'register' && (
                    <span className="auth-input-hint">At least 8 characters</span>
                  )}
                  {mode === 'login' && (
                    <button type="button" className="auth-forgot-link" onClick={() => switchMode('forgot')}>
                      Forgot password?
                    </button>
                  )}
                </div>

                {error && (
                  <div className="auth-error-msg" role="alert">{error}</div>
                )}

                <button
                  id="auth-submit-btn"
                  type="submit"
                  className="auth-submit-pill-btn"
                  disabled={loading}
                >
                  {loading
                    ? (mode === 'login' ? 'Signing in...' : 'Creating account...')
                    : (mode === 'login' ? 'Start Designing →' : 'Create Account →')
                  }
                </button>
              </form>

              {/* Mode Switcher */}
              <div className="auth-bottom-switch">
                <p style={{ margin: '4px 0' }}>
                  {mode === 'login' ? "Don't have an account? " : "Already have an account? "}
                  <button
                    type="button"
                    className="auth-switch-link-btn"
                    onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                  >
                    {mode === 'login' ? 'Register here' : 'Sign In'}
                  </button>
                </p>
              </div>
            </>
          ) : (
            <>
              {/* Guest Form */}
              <form onSubmit={handleGuestSubmit} noValidate className="auth-form-el">
                <div className="auth-input-group">
                  <label className="auth-input-label" htmlFor="auth-guest-name">Your Name</label>
                  <input
                    id="auth-guest-name"
                    type="text"
                    placeholder="e.g. John Doe"
                    className="auth-custom-input"
                    value={guestNameInput}
                    onChange={(e) => setGuestNameInput(e.target.value)}
                    disabled={loading}
                    autoFocus
                    required
                  />
                </div>

                {error && (
                  <div className="auth-error-msg" role="alert">{error}</div>
                )}

                <button
                  id="auth-guest-submit-btn"
                  type="submit"
                  className="auth-submit-pill-btn"
                  disabled={loading}
                >
                  Start Designing →
                </button>
              </form>

              {/* Mode Switcher */}
              <div className="auth-bottom-switch">
                <p style={{ margin: '4px 0' }}>
                  <button
                    type="button"
                    className="auth-switch-link-btn"
                    onClick={() => switchMode('login')}
                  >
                    ← Back to Sign In
                  </button>
                </p>
              </div>
            </>
          )}

          <div className="auth-card-footer">
            <p>By signing up, I agree to the <span className="footer-link">Terms of Use</span> and <span className="footer-link">Privacy Policy</span>.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

// FastAPI returns validation errors as a list; show them as one sentence.
function formatError(data, fallback) {
  const d = data && data.detail;
  if (Array.isArray(d)) {
    return d.map((e) => {
      const field = Array.isArray(e.loc) ? e.loc[e.loc.length - 1] : '';
      if (field === 'email') return 'Please enter a valid email address';
      if (field === 'password') return 'Password must be 8 to 72 characters';
      return e.msg;
    }).join('. ');
  }
  return d || (data && data.message) || fallback;
}
