import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { api, ApiError } from '../api';
import { AuthLayout } from '../components/AuthLayout';
import { Field } from '../components/Field';
import { useSession } from '@campus-os/web-session';

export function SignIn() {
  const { start, expired } = useSession();
  const { state, search } = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      start(await api.signIn({ email: email.trim(), password }));
    } catch (err) {
      const { status, message } = err as ApiError;
      // 400 means the password is too short to exist, so it is simply wrong.
      setError(
        status === 401 || status === 400
          ? 'That email and password do not match. Try again.'
          : message,
      );
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <form onSubmit={submit}>
        <h1>Sign in</h1>
        {expired && !error && (
          <p className="notice" role="status">
            Your session expired. Sign in again to continue.
          </p>
        )}
        {error && (
          <p className="notice notice-error" role="alert">
            {error}
          </p>
        )}
        <Field
          label="University email"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="name@university.edu"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          label="Password"
          type="password"
          name="password"
          autoComplete="current-password"
          placeholder="Your password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <p className="forgot">
          <Link
            to={{ pathname: '/forgot-password', search }}
            state={{ ...state, email: email.trim() }}
          >
            Forgot password?
          </Link>
        </p>
        <button className="button button-wide" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <p className="auth-switch">
          New here?{' '}
          <Link to={{ pathname: '/signup', search }} state={state}>
            Create an account
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
