import type { ReactNode } from 'react';
import type { ApiError, OrderStatus, Piasters } from '../api';
import { formatMoney } from '../money';
import { STATUS_LABELS } from '../order-status';

export function Money({ amount }: { amount: Piasters }) {
  return <span className="money">{formatMoney(amount)}</span>;
}

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`status status-${status}`}>{STATUS_LABELS[status]}</span>
  );
}

export function ErrorNotice({ error }: { error: ApiError | string | null }) {
  if (!error) return null;
  return (
    <p className="notice notice-error" role="alert">
      {typeof error === 'string' ? error : error.message}
    </p>
  );
}

/** Loading, failed or loaded, for a page's main data. */
export function LoadState({
  loading,
  error,
  children,
}: {
  loading: boolean;
  error: ApiError | null;
  children: ReactNode;
}) {
  if (loading) return <p className="muted">Loading…</p>;
  if (error) return <ErrorNotice error={error} />;
  return children;
}

const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
});

const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

export function Time({ at, withDate }: { at: string; withDate?: boolean }) {
  const date = new Date(at);
  return (
    <time dateTime={at}>
      {(withDate ? dateTimeFormat : timeFormat).format(date)}
    </time>
  );
}
