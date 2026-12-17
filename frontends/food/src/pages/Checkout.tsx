import { useSession } from '@campus-os/web-session';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, type ApiError, type Checkout as CheckoutResult } from '../api';
import { useCart } from '../cart';
import { ErrorNotice } from '../components/Bits';
import { CartSummary } from '../components/CartSummary';
import { formatMoney } from '../money';

/** Payments are sandbox only: the food service's fake provider. */
export const PAYMENT_METHODS = [
  {
    id: 'fake_success',
    label: 'Test card: payment succeeds',
    hint: 'Sandbox payment. No real money moves.',
  },
  {
    id: 'fake_declined',
    label: 'Test card: payment is declined',
    hint: 'Shows what a failed payment looks like. No order is made.',
  },
] as const;

const POLL_MS = 2_000;
const POLL_TRIES = 60;

export function Checkout() {
  const { withToken } = useSession();
  const { cart, total, renewKey, clear } = useCart();
  const navigate = useNavigate();
  const [method, setMethod] = useState<string>(PAYMENT_METHODS[0].id);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  // After a payment we got no answer for, retry exactly the same payment.
  const [uncertain, setUncertain] = useState(false);
  const alive = useRef(true);

  // Set on every mount: StrictMode mounts, unmounts and mounts again in dev.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function settle(result: CheckoutResult) {
    let checkout = result;
    // Pending payments are confirmed later by the provider.
    for (
      let tries = 0;
      alive.current &&
      tries < POLL_TRIES &&
      (checkout.status === 'pending' ||
        (checkout.status === 'succeeded' && !checkout.orderId));
      tries++
    ) {
      setWaiting(true);
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      checkout = await withToken((token) =>
        api.getCheckout(checkout.checkoutId, token),
      );
    }
    if (!alive.current) return;
    setWaiting(false);

    if (checkout.status === 'succeeded' && checkout.orderId) {
      clear();
      navigate(`/orders/${checkout.orderId}`, { replace: true });
    } else if (checkout.status === 'failed') {
      renewKey();
      setUncertain(false);
      setError(
        `${checkout.failureReason ?? 'Payment failed'}. No order was made and you were not charged.`,
      );
    } else {
      setError(
        'The payment is still being confirmed. Check My orders in a minute.',
      );
    }
  }

  async function pay() {
    if (!cart) return;
    setBusy(true);
    setError('');
    try {
      const result = await withToken((token) =>
        api.startCheckout(
          {
            shopId: cart.shopId,
            items: cart.lines.map(({ itemId, quantity }) => ({
              itemId,
              quantity,
            })),
            paymentMethod: method,
          },
          cart.checkoutKey,
          token,
        ),
      );
      setUncertain(false);
      await settle(result);
    } catch (err) {
      const { status, message } = err as ApiError;
      if (status === 0 || status >= 500) {
        // It may have gone through: keep the key so paying again can't charge twice.
        setUncertain(true);
        setError(
          `${message} If the payment went through, paying again won't charge you twice.`,
        );
      } else {
        // The service refused the cart (closed shop, item gone): nothing was paid.
        renewKey();
        setUncertain(false);
        setError(
          // The earlier attempt with this key was for another card or cart
          // (e.g. the page was reloaded after a failed attempt).
          status === 409 && message.includes('Idempotency-Key')
            ? 'Your last payment attempt was for a different card or cart. Press Pay again to start a new payment.'
            : message,
        );
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  if (!cart) {
    return (
      <>
        <h1>Checkout</h1>
        <p className="muted">
          Your cart is empty. <Link to="/shops">Find something to eat</Link>.
        </p>
      </>
    );
  }

  return (
    <>
      <h1>Checkout</h1>
      <div className="menu-layout">
        <section className="card">
          <h2>Payment</h2>
          <ErrorNotice error={error} />
          <fieldset className="choices" disabled={busy || uncertain}>
            <legend className="muted">
              {uncertain
                ? 'Finish this payment before choosing another card.'
                : 'Choose a card'}
            </legend>
            {PAYMENT_METHODS.map((option) => (
              <label key={option.id} className="choice">
                <input
                  type="radio"
                  name="payment"
                  value={option.id}
                  checked={method === option.id}
                  onChange={() => setMethod(option.id)}
                />
                <span>
                  <strong>{option.label}</strong>
                  <span className="muted">{option.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <p className="muted small">
            Prices are checked by the shop when you pay, so the total can change
            if an offer just ended.
          </p>
          <button className="button button-wide" onClick={pay} disabled={busy}>
            {waiting
              ? 'Confirming payment…'
              : busy
                ? 'Paying…'
                : uncertain
                  ? 'Try the payment again'
                  : `Pay ${formatMoney(total)}`}
          </button>
        </section>
        <CartSummary checkout={false} />
      </div>
    </>
  );
}
