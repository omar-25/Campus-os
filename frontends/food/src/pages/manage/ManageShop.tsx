import { ArrowLeft } from 'lucide-react';
import {
  Link,
  NavLink,
  Outlet,
  useOutletContext,
  useParams,
} from 'react-router';
import { api, type ShopWithMenu } from '../../api';
import { LoadState } from '../../components/Bits';
import { useLoad } from '../../use-load';

interface ShopContext {
  shop: ShopWithMenu;
  reload: () => Promise<void>;
}

/** The shop the manage tabs work on. */
export const useManagedShop = () => useOutletContext<ShopContext>();

export function ManageShop() {
  const { shopId = '' } = useParams();
  const shop = useLoad((token) => api.getShop(shopId, token), [shopId]);

  return (
    <>
      <Link className="back-link" to="/manage">
        <ArrowLeft size={16} aria-hidden /> All shops
      </Link>
      <LoadState loading={shop.loading} error={shop.error}>
        {shop.data && (
          <>
            <div className="order-head">
              <div>
                <h1>{shop.data.name}</h1>
                <p className="muted">{shop.data.location}</p>
              </div>
              <span
                className={`open-state ${shop.data.isOpen ? 'is-open' : 'is-closed'}`}
              >
                {shop.data.isOpen ? 'Open' : 'Closed'}
              </span>
            </div>
            <nav className="tabs" aria-label="Shop">
              <NavLink to="" end>
                Orders
              </NavLink>
              <NavLink to="menu">Menu</NavLink>
              <NavLink to="settings">Settings</NavLink>
            </nav>
            <Outlet
              context={
                { shop: shop.data, reload: shop.reload } satisfies ShopContext
              }
            />
          </>
        )}
      </LoadState>
    </>
  );
}
