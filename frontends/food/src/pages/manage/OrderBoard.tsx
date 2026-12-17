import { useSession } from '@campus-os/web-session';
import { useState, type FormEvent } from 'react';
import { api, type ApiError, type Order, type OrderStatus } from '../../api';
import { ErrorNotice, LoadState, Money, Time } from '../../components/Bits';
import { ACTIVE_STATUSES, canReject, NEXT_STEP } from '../../order-status';
import { useLoad } from '../../use-load';
import { useManagedShop } from './ManageShop';

/** New orders show up within this time. Status pages for students are live. */
export const BOARD_REFRESH_MS = 5_000;

const COLUMNS: { status: OrderStatus; title: string }[] = [
  { status: 'placed', title: 'New' },
  { status: 'accepted', title: 'Accepted' },
  { status: 'preparing', title: 'Preparing' },
  { status: 'ready', title: 'Ready for pickup' },
];

export function OrderBoard() {
  const { shop } = useManagedShop();
  const orders = useLoad(
    (token) => api.listShopOrders(shop.id, ACTIVE_STATUSES, token),
    [shop.id],
    BOARD_REFRESH_MS,
  );
  const [error, setError] = useState('');

  return (
    <LoadState loading={orders.loading} error={orders.error}>
      <ErrorNotice error={error} />
      {!shop.isOpen && (
        <p className="notice">
          The shop is closed, so no new orders can come in.
        </p>
      )}
      <div className="board">
        {COLUMNS.map((column) => {
          // Oldest first: the order that has waited longest is on top.
          const inColumn = (orders.data ?? [])
            .filter((order) => order.status === column.status)
            .reverse();
          return (
            <section
              key={column.status}
              className="board-column"
              aria-label={column.title}
            >
              <h2>
                {column.title} <span className="muted">{inColumn.length}</span>
              </h2>
              {inColumn.map((order) => (
                <OrderCard
                  key={order.id}
                  order={order}
                  onChanged={() => {
                    setError('');
                    return orders.reload();
                  }}
                  onError={(message) => {
                    setError(message);
                    return orders.reload();
                  }}
                />
              ))}
            </section>
          );
        })}
      </div>
    </LoadState>
  );
}

interface OrderCardProps {
  order: Order;
  onChanged: () => Promise<void>;
  onError: (message: string) => Promise<void>;
}

function OrderCard({ order, onChanged, onError }: OrderCardProps) {
  const { withToken } = useSession();
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const next = NEXT_STEP[order.status];

  async function change(status: OrderStatus, why?: string) {
    setBusy(true);
    try {
      await withToken((token) =>
        api.changeOrderStatus(order.id, status, why, token),
      );
      await onChanged();
    } catch (err) {
      const { status: http, message } = err as ApiError;
      // 409: someone else changed it first. The reload shows where it is now.
      await onError(
        http === 409 ? `Order ${order.pickupCode}: ${message}` : message,
      );
      setBusy(false);
    }
  }

  function reject(event: FormEvent) {
    event.preventDefault();
    if (reason.trim()) void change('rejected', reason.trim());
  }

  return (
    <article className="order-card" aria-label={`Order ${order.pickupCode}`}>
      <header>
        <strong className="pickup-code small">{order.pickupCode}</strong>
        <span className="muted">
          <Time at={order.createdAt} />
        </span>
      </header>
      <ul>
        {order.lines.map((line) => (
          <li key={line.itemId}>
            {line.quantity} × {line.name}
          </li>
        ))}
      </ul>
      <p className="cart-total">
        <span>Paid</span>
        <Money amount={order.total} />
      </p>
      {rejecting ? (
        <form onSubmit={reject} className="reject-form">
          <label>
            Why can't you make it? The student sees this.
            <textarea
              required
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Sold out of chicken today"
              autoFocus
            />
          </label>
          <div className="row">
            <button className="button button-danger" disabled={busy}>
              Reject order
            </button>
            <button
              type="button"
              className="button button-outline"
              onClick={() => setRejecting(false)}
              disabled={busy}
            >
              Keep it
            </button>
          </div>
        </form>
      ) : (
        <div className="row">
          {next && (
            <button
              className="button"
              disabled={busy}
              onClick={() => void change(next.status)}
            >
              {next.action}
            </button>
          )}
          {canReject(order.status) && (
            <button
              className="button button-outline"
              disabled={busy}
              onClick={() => setRejecting(true)}
            >
              Reject
            </button>
          )}
        </div>
      )}
    </article>
  );
}
