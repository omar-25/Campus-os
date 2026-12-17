import { useSession } from '@campus-os/web-session';
import { useState, type FormEvent } from 'react';
import { api, type ApiError, type CampusUser } from '../../api';
import { ErrorNotice } from '../../components/Bits';
import { Field } from '../../components/Field';
import { isAdmin } from '../../roles';
import { useLoad } from '../../use-load';
import { useManagedShop } from './ManageShop';

export function ShopSettings() {
  const { session } = useSession();
  return (
    <div className="settings">
      <OpenClose />
      <Details />
      {session && isAdmin(session.user) && <Staff />}
    </div>
  );
}

function OpenClose() {
  const { shop, reload } = useManagedShop();
  const { withToken } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      await withToken((token) =>
        api.updateShop(shop.id, { isOpen: !shop.isOpen }, token),
      );
      await reload();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>Taking orders</h2>
      <ErrorNotice error={error} />
      <p className="muted">
        {shop.isOpen
          ? 'Open: students can order. Orders already placed carry on if you close.'
          : 'Closed: students can see the menu but not order.'}
      </p>
      <button
        className={`button ${shop.isOpen ? 'button-outline' : ''}`}
        onClick={toggle}
        disabled={busy}
      >
        {shop.isOpen ? 'Close the shop' : 'Open the shop'}
      </button>
    </section>
  );
}

function Details() {
  const { shop, reload } = useManagedShop();
  const { withToken } = useSession();
  const [name, setName] = useState(shop.name);
  const [location, setLocation] = useState(shop.location);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNote('');
    try {
      await withToken((token) =>
        api.updateShop(
          shop.id,
          { name: name.trim(), location: location.trim() },
          token,
        ),
      );
      await reload();
      setNote('Saved.');
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Details</h2>
      <ErrorNotice error={error} />
      {note && (
        <p className="notice" role="status">
          {note}
        </p>
      )}
      <Field
        label="Name"
        required
        maxLength={100}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Field
        label="Location"
        required
        maxLength={200}
        value={location}
        onChange={(e) => setLocation(e.target.value)}
      />
      <button className="button" disabled={busy}>
        {busy ? 'Saving…' : 'Save'}
      </button>
    </form>
  );
}

/**
 * Admins only. The food service stores staff as user IDs; their names and
 * roles come from the auth service, which owns accounts.
 */
function Staff() {
  const { shop, reload } = useManagedShop();
  const { withToken } = useSession();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  // People added in this visit, so their names show before the lookup returns.
  const [known, setKnown] = useState<Record<string, CampusUser>>({});
  const people = useLoad(
    (token) =>
      shop.staffIds.length
        ? api.lookupUsers(shop.staffIds, token)
        : Promise.resolve([]),
    [shop.staffIds.join(',')],
  );
  const byId: Record<string, CampusUser> = { ...known };
  for (const person of people.data ?? []) byId[person.id] = person;

  async function save(staffIds: string[]) {
    await withToken((token) => api.setStaff(shop.id, staffIds, token));
    await reload();
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNote('');
    try {
      const user = await withToken((token) =>
        api.findUser(email.trim(), token),
      );
      setKnown((all) => ({ ...all, [user.id]: user }));
      if (shop.staffIds.includes(user.id)) {
        setNote(`${user.name} already works here.`);
      } else {
        await save([...shop.staffIds, user.id]);
        setEmail('');
        setNote(
          user.roles.includes('restaurant_staff')
            ? `${user.name} can now manage this shop.`
            : `${user.name} was added, but needs the Restaurant staff role (on the Accounts page) before they can manage it.`,
        );
      }
    } catch (err) {
      const { status, message } = err as ApiError;
      setError(
        status === 404 ? 'No Campus OS account has that email.' : message,
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove(userId: string) {
    setError('');
    setNote('');
    try {
      await save(shop.staffIds.filter((id) => id !== userId));
    } catch (err) {
      setError((err as ApiError).message);
    }
  }

  return (
    <section className="card">
      <h2>Staff</h2>
      <ErrorNotice error={error} />
      {note && (
        <p className="notice" role="status">
          {note}
        </p>
      )}
      {people.error && (
        <p className="notice notice-error" role="alert">
          Couldn't load staff names: {people.error.message}
        </p>
      )}
      {shop.staffIds.length === 0 ? (
        <p className="muted">Nobody runs this shop yet.</p>
      ) : (
        <ul className="staff-list">
          {shop.staffIds.map((id) => (
            <li key={id}>
              <span>
                {byId[id] ? (
                  <>
                    <strong>{byId[id].name}</strong>
                    <span className="muted">{byId[id].email}</span>
                    {!byId[id].roles.includes('restaurant_staff') && (
                      <span className="chip chip-warning">
                        Needs the Restaurant staff role
                      </span>
                    )}
                  </>
                ) : (
                  <span className="muted">
                    {people.loading || people.error
                      ? `User ${id}`
                      : `No account any more (${id})`}
                  </span>
                )}
              </span>
              <button
                className="button button-outline button-small"
                onClick={() => void remove(id)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="search" onSubmit={add}>
        <Field
          label="Add by email"
          type="email"
          required
          placeholder="name@university.edu"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button className="button" disabled={busy}>
          {busy ? 'Adding…' : 'Add'}
        </button>
      </form>
    </section>
  );
}
