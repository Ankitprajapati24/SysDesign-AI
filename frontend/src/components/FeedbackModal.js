import { useCallback, useEffect, useMemo, useState } from 'react';
import { collectContext, getLastError, sendReport, sendReportWithFiles } from '../utils/telemetry';
import VoiceRecorder, { canRecord } from './VoiceRecorder';

const MAX_IMAGE = 4 * 1024 * 1024;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

const KINDS = [
  { id: 'bug', label: '🐞 Bug', placeholder: 'What went wrong? What did you expect to happen?' },
  { id: 'idea', label: '💡 Idea', placeholder: 'What would make ArcFlow better for you?' },
  { id: 'question', label: '❓ Question', placeholder: 'What would you like to know?' },
  { id: 'praise', label: '👍 Praise', placeholder: 'What do you like?' },
];

// "Send feedback" / "Report a problem" form. Opened from the sidebar, from
// an error message ("Report"), or from the crash screen.
export default function FeedbackModal({ user, initialKind = 'bug', withError = false, onClose, onSent }) {
  const [kind, setKind] = useState(initialKind);
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [includeDetails, setIncludeDetails] = useState(true);
  const [showDetails, setShowDetails] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [voice, setVoice] = useState(null);       // { blob, seconds, url }
  const [shot, setShot] = useState(null);         // { file, url }
  const voiceOk = canRecord();

  const attachImage = useCallback((file) => {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) { setError('Please attach a PNG, JPEG or WebP image.'); return; }
    if (file.size > MAX_IMAGE) { setError('The screenshot is too large. Please attach an image under 4 MB.'); return; }
    setError('');
    setShot({ file, url: URL.createObjectURL(file) }); // the old preview URL is freed by the effect below
  }, []);
  // Paste a screenshot straight from the clipboard (Ctrl+V / Cmd+V) while the form is open.
  useEffect(() => {
    const onPaste = (e) => {
      const item = [...(e.clipboardData?.items || [])].find((i) => i.kind === 'file' && i.type.startsWith('image/'));
      if (item) { e.preventDefault(); attachImage(item.getAsFile()); }
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [attachImage]);
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);

  const lastError = withError ? getLastError() : null;
  // Snapshot when the form opens, so the details show what happened before it.
  const context = useMemo(() => collectContext(lastError ? {
    error_message: lastError.message, error_details: lastError.details,
  } : {}), []); // eslint-disable-line react-hooks/exhaustive-deps

  const signedIn = user && user.role !== 'guest';
  const placeholder = KINDS.find((k) => k.id === kind)?.placeholder;

  const submit = async (e) => {
    e.preventDefault();
    if (message.trim().length < 3 && !voice) {
      setError(voiceOk ? 'Record a voice note or describe it in a few words' : 'Please describe it in a few words');
      return;
    }
    setSending(true);
    setError('');
    try {
      const minimal = { page: context.page, app_version: context.app_version };
      const body = {
        source: 'user',
        kind,
        message: message.trim(),
        contact_email: !signedIn && email.trim() ? email.trim() : undefined,
        context: includeDetails ? context : minimal,
      };
      if (voice || shot) {
        await sendReportWithFiles(body, { voice: voice?.blob, voiceSeconds: voice?.seconds, screenshot: shot?.file });
      } else {
        await sendReport(body);
      }
      setDone(true);
      if (onSent) onSent();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-box feedback-modal" role="dialog" aria-modal="true" aria-labelledby="fb-title">
        <div className="modal-header">
          <h3 id="fb-title">{done ? 'Thank you!' : withError ? 'Report a problem' : 'Send feedback'}</h3>
          <button className="modal-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        {done ? (
          <>
            <p className="verify-text">
              Your report reached the ArcFlow team.
              {signedIn
                ? ' We\'ll reply in Settings → My reports and by email when it\'s fixed.'
                : email.trim() ? ' We\'ll email you when it\'s fixed.' : ''}
            </p>
            <div className="verify-actions">
              <button className="auth-submit-pill-btn verify-primary" onClick={onClose}>Close</button>
            </div>
          </>
        ) : (
          <form onSubmit={submit} noValidate className="feedback-form">
            <div className="fb-kinds" role="radiogroup" aria-label="Type of feedback">
              {KINDS.map((k) => (
                <button key={k.id} type="button" role="radio" aria-checked={kind === k.id}
                  className={`fb-kind ${kind === k.id ? 'active' : ''}`} onClick={() => setKind(k.id)}>
                  {k.label}
                </button>
              ))}
            </div>

            {lastError && (
              <div className="fb-error-box">
                <strong>Error:</strong> {lastError.message}
              </div>
            )}

            {voiceOk && (
              <div className="fb-voice">
                <div className="fb-voice-head">
                  <b>🎙 Explain it in your voice</b>
                  <span>Any language. Talking is usually the quickest way to show us what happened.</span>
                </div>
                <VoiceRecorder value={voice} onChange={(v) => { setVoice(v); setError(''); }} disabled={sending} />
              </div>
            )}

            <label className="auth-input-label" htmlFor="fb-message">
              Message{voiceOk && <span className="fb-optional">{voice ? ' (optional)' : ' (or type it)'}</span>}
            </label>
            <textarea id="fb-message" className="fb-textarea" rows={4} maxLength={5000}
              placeholder={placeholder} value={message}
              onChange={(e) => { setMessage(e.target.value); setError(''); }} disabled={sending} />

            <div className="fb-shot">
              {shot ? (
                <div className="fb-shot-preview">
                  <img src={shot.url} alt="Screenshot to send" />
                  <button type="button" className="vr-link" onClick={() => setShot(null)} disabled={sending}>Remove screenshot</button>
                </div>
              ) : (
                <label className="fb-shot-btn">
                  <input type="file" accept="image/png,image/jpeg,image/webp" disabled={sending}
                    onChange={(e) => { attachImage(e.target.files?.[0]); e.target.value = ''; }} />
                  📎 Attach a screenshot <span>or paste one with Ctrl+V</span>
                </label>
              )}
            </div>

            {!signedIn && (
              <>
                <label className="auth-input-label" htmlFor="fb-email">Email (optional, so we can tell you when it's fixed)</label>
                <input id="fb-email" type="email" className="auth-custom-input fb-input" placeholder="you@example.com"
                  value={email} onChange={(e) => setEmail(e.target.value)} disabled={sending} />
              </>
            )}

            <label className="fb-check">
              <input type="checkbox" checked={includeDetails} onChange={(e) => setIncludeDetails(e.target.checked)} />
              Include technical details (helps us fix it faster)
            </label>
            <button type="button" className="settings-link-btn fb-details-toggle" onClick={() => setShowDetails((s) => !s)}>
              {showDetails ? 'Hide' : 'See'} what will be sent
            </button>
            {showDetails && (
              <div className="fb-details">
                <div><b>Page:</b> {context.page}</div>
                {context.action && <div><b>Last action:</b> {context.action}</div>}
                <div><b>Time:</b> {context.client_time} ({context.timezone})</div>
                <div><b>Screen:</b> {context.screen} · <b>App version:</b> {context.app_version}</div>
                <div><b>Also:</b> your browser, IP address and approximate location (from the IP){signedIn ? ', and your account' : ''}.</div>
                {context.breadcrumbs.length > 0 && (
                  <>
                    <div><b>Recent steps:</b></div>
                    <ol>{context.breadcrumbs.slice(-8).map((c, i) => <li key={i}>{c.type}: {c.msg}</li>)}</ol>
                  </>
                )}
                <div className="fb-privacy">We never send what you typed in other fields, your password, or your design content. Voice notes and screenshots are seen only by the ArchFlow team.</div>
              </div>
            )}

            {error && <div className="auth-error-msg" role="alert">{error}</div>}
            <div className="verify-actions">
              <button type="button" className="verify-later-btn" onClick={onClose} disabled={sending}>Cancel</button>
              <button type="submit" className="auth-submit-pill-btn verify-primary" disabled={sending}>
                {sending ? 'Sending...' : 'Send →'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
