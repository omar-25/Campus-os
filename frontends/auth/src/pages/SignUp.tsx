import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { api, ApiError } from '../api';
import { AuthLayout } from '../components/AuthLayout';
import { Field } from '../components/Field';
import { useSession } from '../session';

type Values = { name: string; email: string; password: string };
type Errors = Partial<Values>;

/** Same limits as the auth service's SignupDto. */
function validate({ name, password }: Values): Errors {
  const errors: Errors = {};
  if (name.length < 3) errors.name = 'Enter at least 3 characters.';
  if (password.length < 8) errors.password = 'Use at least 8 characters.';
  return errors;
}

export function SignUp() {
  const { start } = useSession();
  const { state } = useLocation();
  const [values, setValues] = useState<Values>({
    name: '',
    email: '',
    password: '',
  });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');
  const [created, setCreated] = useState(false);
  const [busy, setBusy] = useState(false);

  const bind = (field: keyof Values) => ({
    name: field,
    value: values[field],
    error: errors[field],
    onChange: (e: { target: { value: string } }) => {
      setValues({ ...values, [field]: e.target.value });
      setErrors({ ...errors, [field]: undefined });
    },
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const account = {
      ...values,
      name: values.name.trim(),
      email: values.email.trim(),
    };
    const found = validate(account);
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      await api.signUp(account);
    } catch (err) {
      const { status, message } = err as ApiError;
      if (status === 409) {
        setErrors({ email: 'This email already has an account.' });
      } else {
        setFormError(message);
      }
      setBusy(false);
      return;
    }
    try {
      const { email, password } = account;
      start(await api.signIn({ email, password }));
    } catch {
      setCreated(true); // the account exists, so don't offer the form again
    }
  }

  if (created) {
    return (
      <AuthLayout>
        <h1>Account created</h1>
        <p className="notice" role="status">
          We couldn't sign you in automatically.
        </p>
        <Link className="button button-wide" to="/signin" state={state}>
          Go to sign in
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <form onSubmit={submit}>
        <h1>Create an account</h1>
        {formError && (
          <p className="notice notice-error" role="alert">
            {formError}
          </p>
        )}
        <Field
          label="Full name"
          autoComplete="name"
          placeholder="Your name"
          required
          {...bind('name')}
        />
        <Field
          label="University email"
          type="email"
          autoComplete="email"
          placeholder="name@university.edu"
          required
          {...bind('email')}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="new-password"
          placeholder="Choose a password"
          hint="At least 8 characters."
          required
          {...bind('password')}
        />
        <button className="button button-wide" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
        <p className="auth-switch">
          Already have an account?{' '}
          <Link to="/signin" state={state}>
            Sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
