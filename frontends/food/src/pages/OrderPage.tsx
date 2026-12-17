import { useSession } from '@campus-os/web-session';
import { Check, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { api, type ApiError, type Order } from '../api';
import {
  ErrorNotice,
  LoadState,
  Money,
  StatusBadge,
  Time,
} from '../components/Bits';
import {
  isFinal,
  isLaterThan,
  STATUS_HELP,
  STATUS_LABELS,
  STEPS,
} from '../order-status';
import { watchOrder, type StatusUpdate } from '../order-stream';
import { useLoad } from '../use-load';

/** Adds a live update to the order, unless it is old news. */
export function applyUpdate(order: Order, update: StatusUpdate): Order {
  if (!isLaterThan(update.status, order.status)) return order;
  return {
    ...order,
    status: update.status,
    history: [
      ...order.history,
      { status: update.status, at: update.at, reason: update.reason },
    ],
  };
}

export function OrderPage() {
  const { orderId = '' } = useParams();
  const { withToken } = useSession();
  const loaded = useLoad((token) => api.getOrder(orderId, token), [orderId]);
  const [order, setOrder] = useState<Order>();
  const [live, setLive] = useState(false);
  const [streamError, setStreamError] = useState<ApiError | null>(null);

  useEffect(() => setOrder(loaded.data), [loaded.data]);

  const following = !!order && !isFinal(order.status);
  useEffect(() => {
    if (!following) return;
    const stop = new AbortController();
    withToken((token) =>
      watchOrder(orderId, token, {
        signal: stop.signal,
        onLive: setLive,
        onStatus: (update) =>
          setOrder((current) => current && applyUpdate(current, update)),
      }),
    )
      .catch((error: ApiError) => setStreamError(error))
      .finally(() => setLive(false));
    return () => stop.abort();
  }, [following, orderId, withToken]);

  return (
    <LoadState loading={loaded.loading} error={loaded.error}>
      {order && (
        <>
          <div className="order-head">
            <div>
              <h1>{order.shopName}</h1>
              <p className="muted">
                Ordered <Time at={order.createdAt} withDate />
              </p>
            </div>
            <StatusBadge status={order.status} />
          </div>
          <ErrorNotice error={streamError} />

          <div className="order-layout">
            <section className="card">
              {order.status !== 'rejected' && order.status !== 'collected' && (
                <div className="pickup">
                  <span className="muted">Pickup code</span>
                  <strong className="pickup-code">{order.pickupCode}</strong>
                </div>
              )}
              <p className="live-note" role="status" aria-live="polite">
                {isFinal(order.status)
                  ? STATUS_HELP[order.status]
                  : live
                    ? `${STATUS_HELP[order.status]} This page updates by itself.`
                    : `${STATUS_HELP[order.status]} Reconnecting for live updates…`}
              </p>
              <Timeline order={order} />
            </section>

            <section className="card">
              <h2>Items</h2>
              <ul className="cart-lines">
                {order.lines.map((line) => (
                  <li key={line.itemId}>
                    <span className="cart-line-name">
                      {line.quantity} × {line.name}
                    </span>
                    <Money amount={line.unitPrice * line.quantity} />
                  </li>
                ))}
              </ul>
              <p className="cart-total">
                <span>Paid</span>
                <Money amount={order.total} />
              </p>
            </section>
          </div>
        </>
      )}
    </LoadState>
  );
}

function Timeline({ order }: { order: Order }) {
  const reached = new Map(
    order.history.map((change) => [change.status, change]),
  );
  const rejection = reached.get('rejected');
  // A rejected order shows the steps it reached, then the rejection.
  const steps = rejection ? STEPS.filter((step) => reached.has(step)) : STEPS;

  return (
    <ol className="timeline">
      {steps.map((step) => {
        const change = reached.get(step);
        const current = step === order.status;
        return (
          <li
            key={step}
            className={`${change ? 'is-done' : ''} ${current ? 'is-current' : ''}`}
            aria-current={current ? 'step' : undefined}
          >
            <span className="timeline-dot" aria-hidden>
              {change && <Check size={14} />}
            </span>
            <span className="timeline-label">{STATUS_LABELS[step]}</span>
            {change && (
              <span className="muted">
                <Time at={change.at} />
              </span>
            )}
          </li>
        );
      })}
      {rejection && (
        <li className="is-rejected is-current" aria-current="step">
          <span className="timeline-dot" aria-hidden>
            <X size={14} />
          </span>
          <span className="timeline-label">
            Rejected
            {rejection.reason && (
              <span className="reason">Reason: {rejection.reason}</span>
            )}
          </span>
          <span className="muted">
            <Time at={rejection.at} />
          </span>
        </li>
      )}
    </ol>
  );
}
