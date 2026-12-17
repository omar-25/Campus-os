import { ROLES } from '../api';
import { useSession } from '@campus-os/web-session';

export function Account() {
  const { session, signOut } = useSession();
  if (!session) return null;
  const { name, email, roles } = session.user;
  return (
    <>
      <h1>Your account</h1>
      <section className="card">
        <dl className="details">
          <dt>Name</dt>
          <dd>{name}</dd>
          <dt>Email</dt>
          <dd>{email}</dd>
          <dt>Roles</dt>
          <dd className="chips">
            {roles.map((role) => (
              <span className="chip" key={role}>
                {ROLES[role]}
              </span>
            ))}
          </dd>
        </dl>
        <button className="button button-outline" onClick={signOut}>
          Sign out
        </button>
      </section>
    </>
  );
}
