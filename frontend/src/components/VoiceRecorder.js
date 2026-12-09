import { useEffect, useRef, useState } from 'react';

const MAX_SECONDS = 180;
// The first format this browser can record (Chrome/Firefox: WebM/Opus, Safari: MP4/AAC).
const FORMATS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const canRecord = () =>
  typeof window !== 'undefined' && !!window.MediaRecorder && !!navigator.mediaDevices?.getUserMedia;

// Records a short voice note with the browser's MediaRecorder API. The recording
// stays in the browser until the form is sent; nothing is uploaded while recording.
export default function VoiceRecorder({ value, onChange, disabled }) {
  const [state, setState] = useState('idle');   // idle | asking | recording
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const rec = useRef(null);
  const stream = useRef(null);
  const timer = useRef(null);
  const started = useRef(0);
  const url = useRef('');

  const release = () => {
    clearInterval(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop()); // turns the microphone light off
    stream.current = null;
  };
  // Stop the microphone if the form closes mid-recording; free the preview URL.
  useEffect(() => () => {
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop();
    release();
    if (url.current) URL.revokeObjectURL(url.current);
  }, []);

  const start = async () => {
    setError('');
    setState('asking');
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      setState('idle');
      setError(e.name === 'NotAllowedError'
        ? 'Microphone access is blocked. Allow it from the icon in your address bar, or type your message instead.'
        : 'No microphone was found. You can type your message instead.');
      return;
    }
    const mimeType = FORMATS.find((f) => window.MediaRecorder.isTypeSupported?.(f));
    const chunks = [];
    const r = new window.MediaRecorder(stream.current, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32000 });
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = () => {
      const blob = new Blob(chunks, { type: r.mimeType || mimeType || 'audio/webm' });
      const secs = (Date.now() - started.current) / 1000;
      release();
      setState('idle');
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = URL.createObjectURL(blob);
      onChange({ blob, seconds: secs, url: url.current });
    };
    rec.current = r;
    started.current = Date.now();
    setSeconds(0);
    r.start(1000);
    setState('recording');
    timer.current = setInterval(() => {
      const s = (Date.now() - started.current) / 1000;
      setSeconds(s);
      if (s >= MAX_SECONDS && r.state === 'recording') r.stop();
    }, 250);
  };

  const stop = () => rec.current && rec.current.state === 'recording' && rec.current.stop();
  const remove = () => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = '';
    onChange(null);
  };

  return (
    <div className={`vr ${state === 'recording' ? 'live' : ''}`}>
      {value ? (
        <div className="vr-done">
          <audio controls src={value.url} preload="metadata" aria-label="Your voice note" />
          <div className="vr-row">
            <span className="vr-len">Voice note · {fmt(value.seconds)}</span>
            <button type="button" className="vr-link" onClick={remove} disabled={disabled}>Delete</button>
            <button type="button" className="vr-link" onClick={() => { remove(); start(); }} disabled={disabled}>Record again</button>
          </div>
        </div>
      ) : state === 'recording' ? (
        <div className="vr-row">
          <span className="vr-dot" aria-hidden="true" />
          <span className="vr-time" aria-live="off">{fmt(seconds)} / {fmt(MAX_SECONDS)}</span>
          <button type="button" className="vr-btn stop" onClick={stop}>■ Stop</button>
        </div>
      ) : (
        <button type="button" className="vr-btn" onClick={start} disabled={disabled || state === 'asking'}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8" /></svg>
          {state === 'asking' ? 'Allow the microphone…' : 'Record a voice note'}
        </button>
      )}
      {error && <div className="vr-error" role="alert">{error}</div>}
    </div>
  );
}
