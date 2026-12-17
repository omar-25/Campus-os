import { Minus, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { MAX_QUANTITY, useCart } from '../cart';
import { Money } from './Bits';

/** The cart beside a menu, or as the start of the checkout page. */
export function CartSummary({ checkout = true }: { checkout?: boolean }) {
  const { cart, total, setQuantity } = useCart();

  return (
    <aside className="cart card" aria-label="Cart">
      <h2>Your cart</h2>
      {!cart ? (
        <p className="muted">Empty. Add something from a menu.</p>
      ) : (
        <>
          <p className="muted">From {cart.shopName}</p>
          <ul className="cart-lines">
            {cart.lines.map((line) => (
              <li key={line.itemId}>
                <span className="cart-line-name">{line.name}</span>
                <span className="stepper">
                  <button
                    className="icon-button"
                    onClick={() => setQuantity(line.itemId, line.quantity - 1)}
                    aria-label={`One less ${line.name}`}
                  >
                    <Minus size={16} aria-hidden />
                  </button>
                  <span aria-label={`${line.name} quantity`}>
                    {line.quantity}
                  </span>
                  <button
                    className="icon-button"
                    onClick={() => setQuantity(line.itemId, line.quantity + 1)}
                    disabled={line.quantity >= MAX_QUANTITY}
                    aria-label={`One more ${line.name}`}
                  >
                    <Plus size={16} aria-hidden />
                  </button>
                </span>
                <Money amount={line.price * line.quantity} />
              </li>
            ))}
          </ul>
          <p className="cart-total">
            <span>Total</span>
            <Money amount={total} />
          </p>
          {checkout && (
            <Link className="button button-wide" to="/checkout">
              Go to checkout
            </Link>
          )}
        </>
      )}
    </aside>
  );
}
