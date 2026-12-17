import { ArrowLeft, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, type MenuItem } from '../api';
import { useCart } from '../cart';
import { LoadState, Money, Time } from '../components/Bits';
import { CartSummary } from '../components/CartSummary';
import { useLoad } from '../use-load';

export function ShopMenu() {
  const { shopId = '' } = useParams();
  const shop = useLoad((token) => api.getShop(shopId, token), [shopId]);
  const { cart, add, replace } = useCart();
  // An item from another shop waiting for "start a new cart".
  const [blocked, setBlocked] = useState<MenuItem | null>(null);

  const data = shop.data;

  function addItem(item: MenuItem) {
    if (!data) return;
    if (!add(data, item)) setBlocked(item);
  }

  return (
    <>
      <Link className="back-link" to="/shops">
        <ArrowLeft size={16} aria-hidden /> All shops
      </Link>
      <LoadState loading={shop.loading} error={shop.error}>
        {data && (
          <div className="menu-layout">
            <section>
              <h1>{data.name}</h1>
              <p className="muted">{data.location}</p>
              {!data.isOpen && (
                <p className="notice" role="status">
                  This shop is closed right now. You can look at the menu, but
                  not order.
                </p>
              )}
              {blocked && cart && (
                <div className="notice" role="alert">
                  <p>
                    Your cart has items from {cart.shopName}. An order comes
                    from one shop.
                  </p>
                  <div className="row">
                    <button
                      className="button"
                      onClick={() => {
                        replace(data, blocked);
                        setBlocked(null);
                      }}
                    >
                      Start a new cart
                    </button>
                    <button
                      className="button button-outline"
                      onClick={() => setBlocked(null)}
                    >
                      Keep my cart
                    </button>
                  </div>
                </div>
              )}
              {data.menu.length === 0 && (
                <p className="muted">Nothing on the menu yet.</p>
              )}
              <ul className="menu-list">
                {data.menu.map((item) => (
                  <li key={item.id} className="menu-item">
                    <div className="menu-item-text">
                      <strong>{item.name}</strong>
                      {item.description && (
                        <span className="muted">{item.description}</span>
                      )}
                      {item.onOffer && item.offerEndsAt && (
                        <span className="offer-note">
                          Offer ends <Time at={item.offerEndsAt} withDate />
                        </span>
                      )}
                    </div>
                    <div className="price">
                      {item.onOffer && (
                        <s className="muted" aria-label="Regular price">
                          <Money amount={item.regularPrice} />
                        </s>
                      )}
                      <Money amount={item.price} />
                    </div>
                    <button
                      className="icon-button add-button"
                      onClick={() => addItem(item)}
                      disabled={!data.isOpen}
                      aria-label={`Add ${item.name}`}
                      title="Add to cart"
                    >
                      <Plus size={18} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <CartSummary />
          </div>
        )}
      </LoadState>
    </>
  );
}
