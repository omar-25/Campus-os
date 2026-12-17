import { useSession } from '@campus-os/web-session';
import { MapPin } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, type ApiError } from '../../api';
import { ErrorNotice, LoadState } from '../../components/Bits';
import { Field } from '../../components/Field';
import { isAdmin } from '../../roles';
import { useLoad } from '../../use-load';

export function ManageShops() {
  const { session } = useSession();
  const admin = !!session && isAdmin(session.user);
  // Admins run every shop; staff only the ones they are assigned to.
  const shops = useLoad(
    (token) => (admin ? api.listShops(token) : api.listMyShops(token)),
    [admin],
  );

  return (
    <>
      <h1>Manage shops</h1>
      <LoadState loading={shops.loading} error={shops.error}>
        {shops.data?.length === 0 && (
          <p className="muted">
            {admin
              ? 'No shops yet. Create the first one below.'
              : 'You are not assigned to a shop yet. Ask an admin to add you.'}
          </p>
        )}
        <ul className="shop-grid">
          {shops.data?.map((shop) => (
            <li key={shop.id}>
              <Link className="shop-card" to={`/manage/${shop.id}`}>
                <strong>{shop.name}</strong>
                <span className="muted shop-location">
                  <MapPin size={15} aria-hidden /> {shop.location}
                </span>
                <span
                  className={`open-state ${shop.isOpen ? 'is-open' : 'is-closed'}`}
                >
                  {shop.isOpen ? 'Open' : 'Closed'}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </LoadState>
      {admin && <CreateShop />}
    </>
  );
}

function CreateShop() {
  const { withToken } = useSession();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const shop = await withToken((token) =>
        api.createShop({ name: name.trim(), location: location.trim() }, token),
      );
      navigate(`/manage/${shop.id}/settings`);
    } catch (err) {
      setError((err as ApiError).message);
      setBusy(false);
    }
  }

  return (
    <form className="card form-card" onSubmit={submit}>
      <h2>New shop</h2>
      <ErrorNotice error={error} />
      <Field
        label="Name"
        required
        maxLength={100}
        placeholder="Main Cafeteria"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Field
        label="Location"
        required
        maxLength={200}
        placeholder="Building B, ground floor"
        value={location}
        onChange={(e) => setLocation(e.target.value)}
      />
      <button className="button" disabled={busy}>
        {busy ? 'Creating…' : 'Create shop'}
      </button>
    </form>
  );
}
