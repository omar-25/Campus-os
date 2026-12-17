import { ArrowLeft, Check } from 'lucide-react';
import { useState } from 'react';
import { ApiError } from '../api';
import { clock, useCountdown } from '../countdown';
import { CodeInput, type CodeStatus } from './CodeInput';

const LENGTH = 6;
const SHAKE_MS = 420;
const SUCCESS_MS = 650;

interface CodeStepProps<T> {
  email: string;
  resendAt: string;
  backLabel: string;
  onBack: () => void;
  onRestart: (message: string) => void;
  verify: (code: string) => Promise<T>;
  resend: () => Promise<{ resendAt: string }>;
  successText: string;
  onVerified: (result: T) => void;
}

type Note = { text: string; tone: 'error' | 'info' | 'success' } | null;

export function CodeStep<T>({
  email,
  resendAt: firstResendAt,
  backLabel,
  onBack,
  onRestart,
  verify,
  resend,
  successText,
  onVerified,
}: CodeStepProps<T>) {
  const [resendAt, setResendAt] = useState(firstResendAt);
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<CodeStatus>('idle');
  const [rejections, setRejections] = useState(0);
  const [locked, setLocked] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [resending, setResending] = useState(false);
  const resendIn = useCountdown(Date.parse(resendAt));

  async function check(entered: string) {
    setStatus('busy');
    setNote(null);
    try {
      const result = await verify(entered);
      setStatus('success');
      setNote({ text: successText, tone: 'success' });
      setTimeout(() => onVerified(result), SUCCESS_MS);
    } catch (err) {
      const { status: http, message } = err as ApiError;
      if (http === 404) return onRestart(message);
      setStatus('error');
      setRejections((n) => n + 1);
      setNote({ text: message, tone: 'error' });
      if (http === 410 || http === 429) setLocked(true);
      setTimeout(() => {
        setCode('');
        setStatus((s) => (s === 'error' ? 'idle' : s));
      }, SHAKE_MS);
    }
  }

  function change(value: string) {
    setCode(value);
    if (note?.tone === 'error' && !locked) setNote(null);
    if (status === 'error') setStatus('idle');
    if (value.length === LENGTH && status !== 'busy') void check(value);
  }

  async function sendAgain() {
    setResending(true);
    try {
      const next = await resend();
      setResendAt(next.resendAt);
      setCode('');
      setLocked(false);
      setStatus('idle');
      setNote({ text: 'New code sent. The old one no longer works.', tone: 'info' });
      setTimeout(() => document.getElementById('email-code')?.focus());
    } catch (err) {
      const { status: http, message, retryAfter } = err as ApiError;
      if (http === 404) return onRestart(message);
      setNote({ text: message, tone: 'error' });
      if (retryAfter) {
        setResendAt(new Date(Date.now() + retryAfter * 1000).toISOString());
      }
    } finally {
      setResending(false);
    }
  }

  const done = status === 'success';

  return (
    <div className="verify">
      <button type="button" className="back-link" onClick={onBack} disabled={done}>
        <ArrowLeft size={16} aria-hidden /> {backLabel}
      </button>
      <h1>Check your email</h1>
      <p className="verify-lead">
        We sent a {LENGTH}-digit code to <strong>{email}</strong>. It works
        for 10 minutes.
      </p>

      <label className="code-label" htmlFor="email-code">
        Verification code
      </label>
      <CodeInput
        id="email-code"
        value={code}
        onChange={change}
        status={status}
        rejections={rejections}
        length={LENGTH}
        disabled={locked || done}
        readOnly={status === 'busy'}
        describedBy="email-code-note"
      />
      <p
        id="email-code-note"
        className={`code-note${note ? ` code-note-${note.tone}` : ''}`}
        role="status"
        aria-live="polite"
      >
        {note && (
          <span key={note.text} className="code-note-text">
            {note.tone === 'success' && <Check size={16} aria-hidden />}
            {note.text}
          </span>
        )}
        {!note && status === 'busy' && <span className="code-note-text">Checking…</span>}
      </p>

      <div className="resend">
        <span>Didn't get it? Check spam, or</span>
        <button
          type="button"
          className="text-button"
          onClick={sendAgain}
          disabled={resendIn > 0 || resending || done}
        >
          {resending
            ? 'Sending…'
            : resendIn > 0
              ? `resend in ${clock(resendIn)}`
              : 'send a new code'}
        </button>
      </div>
    </div>
  );
}
