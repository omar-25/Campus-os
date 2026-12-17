import { MapPin } from 'lucide-react';
import { Link } from 'react-router';
import { api } from '../api';
import { LoadState } from '../components/Bits';
import { useLoad } from '../use-load';

export function Shops() {
  const shops = useLoad((token) => api.listShops(token), []);
  return (
    <>
      <h1>Order food</h1>
      <LoadState loading={shops.loading} error={shops.error}>
        {shops.data?.length === 0 && (
          <p className="muted">No shops are on Campus OS yet.</p>
        )}
        <ul className="shop-grid">
          {shops.data?.map((shop) => (
            <li key={shop.id}>
              <Link className="shop-card" to={`/shops/${shop.id}`}>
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
    </>
  );
}
