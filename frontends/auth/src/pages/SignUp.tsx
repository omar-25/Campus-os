import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { api, ApiError, type SignupStarted } from '../api';
import { AuthLayout } from '../components/AuthLayout';
import { CodeStep } from '../components/CodeStep';
import { ErrorNotice } from '../components/ErrorNotice';
import { Field } from '../components/Field';
import { clock, useRetryWait } from '../countdown';
import { useSession } from '@campus-os/web-session';

type Values = { name: string; email: string; password: string };
type Errors = Partial<Values>;

const UNIVERSITY_DOMAINS = (
  import.meta.env.VITE_ALLOWED_EMAIL_DOMAINS || 'edu,edu.eg'
)
  .split(',')
  .map((d: string) =>
    d
      .trim()
      .toLowerCase()
      .replace(/^[.@]+/, ''),
  )
  .filter(Boolean);

function isUniversityEmail(email: string) {
  const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  return UNIVERSITY_DOMAINS.some(
    (d: string) => domain === d || domain.endsWith(`.${d}`),
  );
}

/** Same limits as the auth service's SignupDto. */
function validate({ name, email, password }: Values): Errors {
  const errors: Errors = {};
  if (name.length < 3) errors.name = 'Enter at least 3 characters.';
  if (!email.includes('@') || !isUniversityEmail(email)) {
    errors.email = `Use your university email (ending in ${UNIVERSITY_DOMAINS.map((d: string) => `.${d}`).join(' or ')}).`;
  }
  if (password.length < 8) errors.password = 'Use at least 8 characters.';
  return errors;
}

export function SignUp() {
  const { start } = useSession();
  const { state, search } = useLocation();
  const [values, setValues] = useState<Values>({
    name: '',
    email: '',
    password: '',
  });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const retry = useRetryWait();
  const [signup, setSignup] = useState<SignupStarted | null>(null);
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');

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
    retry.wait();
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      setSignup(await api.signUp(account));
      setDirection('forward');
    } catch (err) {
      const { status, message, retryAfter } = err as ApiError;
      if (status === 409) {
        setErrors({ email: 'This email already has an account.' });
      } else {
        setFormError(message);
        retry.wait(retryAfter);
      }
    } finally {
      setBusy(false);
    }
  }

  function backToDetails(message = '') {
    setDirection('back');
    setSignup(null);
    setFormError(message);
  }

  if (signup) {
    return (
      <AuthLayout>
        <div key="code" className="step">
          <CodeStep
            email={signup.email}
            resendAt={signup.resendAt}
            backLabel="Change details"
            onBack={() => backToDetails()}
            onRestart={backToDetails}
            verify={(code) =>
              api.verifySignup({ signupId: signup.signupId, code })
            }
            resend={() => api.resendSignupCode(signup.signupId)}
            successText="Email confirmed"
            onVerified={start}
          />
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <form
        key="details"
        className={`step${direction === 'back' ? ' step-back' : ''}`}
        onSubmit={submit}
        noValidate
      >
        <h1>Create an account</h1>
        <ErrorNotice message={formError} retry={retry} />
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
          hint="Only university emails can sign up."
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
        <button className="button button-wide" disabled={busy || retry.waiting}>
          {busy
            ? 'Sending code…'
            : retry.waiting
              ? `Try again in ${clock(retry.left)}`
              : 'Create account'}
        </button>
        <p className="auth-switch">
          Already have an account?{' '}
          <Link to={{ pathname: '/signin', search }} state={state}>
            Sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
