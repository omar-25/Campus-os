import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, ApiError, ROLES, type Role, type User } from '../api';
import { Field } from '../components/Field';
import { useSession } from '@campus-os/web-session';

const ALL_ROLES = Object.keys(ROLES) as Role[];

function explain(err: unknown): string {
  const { status, message } = err as ApiError;
  if (status === 403 && message === 'Admins only') {
    return 'You are no longer an admin. Sign out and in again to refresh your access.';
  }
  return message;
}

export function Accounts() {
  const { session, withToken } = useSession();
  const [email, setEmail] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(
    call: (token: string) => Promise<User>,
    done: (user: User) => string,
  ) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const result = await withToken(call);
      setUser(result);
      setStatus(done(result));
    } catch (err) {
      setError(explain(err));
    } finally {
      setBusy(false);
    }
  }

  function search(event: FormEvent) {
    event.preventDefault();
    setUser(null);
    void run(
      (token) => api.findUser(email.trim(), token),
      () => '',
    );
  }

  const missing = ALL_ROLES.filter((role) => !user?.roles.includes(role));

  return (
    <>
      <h1>Accounts</h1>
      <section className="card">
        <h2>Accounts and roles</h2>
        <form className="search" onSubmit={search}>
          <Field
            label="Find an account by email"
            type="email"
            name="email"
            placeholder="name@university.edu"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button className="button" disabled={busy}>
            Find account
          </button>
        </form>

        {error && (
          <p className="notice notice-error" role="alert">
            {error}
          </p>
        )}

        {user && (
          <div className="account">
            <div>
              <strong>{user.name}</strong>
              <span className="muted">{user.email}</span>
            </div>
            <ul className="chips" aria-label={`Roles of ${user.name}`}>
              {user.roles.map((role) => {
                const ownAdmin =
                  role === 'admin' && user.id === session?.user.id;
                // The service refuses both of these, so don't offer them.
                const locked = ownAdmin || user.roles.length === 1;
                return (
                  <li className="chip" key={role}>
                    {ROLES[role]}
                    {!locked && (
                      <button
                        aria-label={`Remove ${ROLES[role]}`}
                        disabled={busy}
                        onClick={() =>
                          run(
                            (token) => api.removeRole(user.id, role, token),
                            (u) => `${u.name} is no longer ${ROLES[role]}.`,
                          )
                        }
                      >
                        <X size={14} aria-hidden />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            {missing.length > 0 && (
              <select
                aria-label="Add a role"
                value=""
                disabled={busy}
                onChange={(e) => {
                  const role = e.target.value as Role;
                  void run(
                    (token) => api.addRole(user.id, role, token),
                    (u) => `${u.name} is now ${ROLES[role]}.`,
                  );
                }}
              >
                <option value="" disabled>
                  Add a role
                </option>
                {missing.map((role) => (
                  <option key={role} value={role}>
                    {ROLES[role]}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        <p className="muted" role="status">
          {status && `${status} They need to sign in again to see the change.`}
        </p>
      </section>
    </>
  );
}
