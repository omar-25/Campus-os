import { ArrowLeft } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { api, ApiError, type ResetStarted } from '../api';
import { AuthLayout } from '../components/AuthLayout';
import { CodeStep } from '../components/CodeStep';
import { ErrorNotice } from '../components/ErrorNotice';
import { Field } from '../components/Field';
import { clock, useRetryWait } from '../countdown';
import { useSession } from '@campus-os/web-session';

type Step =
  | { name: 'email' }
  | { name: 'code'; reset: ResetStarted }
  | { name: 'password'; email: string; resetToken: string };

export function ForgotPassword() {
  const { start } = useSession();
  const { state, search } = useLocation();
  const [email, setEmail] = useState<string>(state?.email ?? '');
  const [emailError, setEmailError] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const retry = useRetryWait();
  const [step, setStep] = useState<Step>({ name: 'email' });
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');

  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');

  function go(next: Step, way: 'forward' | 'back' = 'forward') {
    setDirection(way);
    setStep(next);
  }

  function restart(message = '') {
    setFormError(message);
    setPassword('');
    go({ name: 'email' }, 'back');
  }

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    const address = email.trim();
    setFormError('');
    retry.wait();
    if (!address.includes('@')) {
      setEmailError('Enter the email you signed up with.');
      return;
    }
    setBusy(true);
    try {
      go({ name: 'code', reset: await api.forgotPassword(address) });
    } catch (err) {
      const { status, message, retryAfter } = err as ApiError;
      if (status === 404) setEmailError(message);
      else {
        setFormError(message);
        retry.wait(retryAfter);
      }
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (step.name !== 'password') return;
    if (password.length < 8) {
      setPasswordError('Use at least 8 characters.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      start(await api.resetPassword({ resetToken: step.resetToken, password }));
    } catch (err) {
      const { status, message } = err as ApiError;
      setBusy(false);
      if (status === 410) restart(message);
      else setFormError(message);
    }
  }

  const slide = `step${direction === 'back' ? ' step-back' : ''}`;

  if (step.name === 'code') {
    const { reset } = step;
    return (
      <AuthLayout>
        <div key="code" className={slide}>
          <CodeStep
            email={reset.email}
            resendAt={reset.resendAt}
            backLabel="Use a different email"
            onBack={() => restart()}
            onRestart={restart}
            verify={(code) =>
              api.verifyResetCode({ resetId: reset.resetId, code })
            }
            resend={() => api.resendResetCode(reset.resetId)}
            successText="Code confirmed"
            onVerified={({ resetToken }) =>
              go({ name: 'password', email: reset.email, resetToken })
            }
          />
        </div>
      </AuthLayout>
    );
  }

  if (step.name === 'password') {
    return (
      <AuthLayout>
        <form key="password" className={slide} onSubmit={save} noValidate>
          <h1>Choose a new password</h1>
          <p className="verify-lead">
            For <strong>{step.email}</strong>. You'll be signed in right after.
          </p>
          <ErrorNotice message={formError} retry={retry} />
          <input
            type="email"
            name="username"
            autoComplete="username"
            value={step.email}
            readOnly
            hidden
          />
          <Field
            label="New password"
            type="password"
            autoComplete="new-password"
            placeholder="Choose a password"
            hint="At least 8 characters."
            autoFocus
            required
            value={password}
            error={passwordError || undefined}
            onChange={(e) => {
              setPassword(e.target.value);
              setPasswordError('');
            }}
          />
          <button className="button button-wide" disabled={busy}>
            {busy ? 'Saving…' : 'Save and sign in'}
          </button>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <form key="email" className={slide} onSubmit={sendCode} noValidate>
        <Link
          className="back-link"
          to={{ pathname: '/signin', search }}
          state={state}
        >
          <ArrowLeft size={16} aria-hidden /> Back to sign in
        </Link>
        <h1>Reset your password</h1>
        <p className="verify-lead">
          Enter your university email and we'll send you a code.
        </p>
        <ErrorNotice message={formError} retry={retry} />
        <Field
          label="University email"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="name@university.edu"
          required
          value={email}
          error={emailError || undefined}
          onChange={(e) => {
            setEmail(e.target.value);
            setEmailError('');
          }}
        />
        <button className="button button-wide" disabled={busy || retry.waiting}>
          {busy
            ? 'Sending code…'
            : retry.waiting
              ? `Try again in ${clock(retry.left)}`
              : 'Send code'}
        </button>
      </form>
    </AuthLayout>
  );
}
