import type { OrderStatus } from './api';

/** Mirrors the service's transition table (services/food-ordering/src/orders/order-status.ts). */
export const STATUS_LABELS: Record<OrderStatus, string> = {
  placed: 'Placed',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready: 'Ready to collect',
  collected: 'Collected',
  rejected: 'Rejected',
};

/** What the student reads under each step. */
export const STATUS_HELP: Record<OrderStatus, string> = {
  placed: 'Paid. Waiting for the shop to accept it.',
  accepted: 'The shop has your order.',
  preparing: 'Your food is being made.',
  ready: 'Show your pickup code at the counter.',
  collected: 'Enjoy your meal.',
  rejected: 'The shop could not make this order.',
};

/** The happy path, in order. `rejected` can end it at any step before ready. */
export const STEPS: OrderStatus[] = [
  'placed',
  'accepted',
  'preparing',
  'ready',
  'collected',
];

/** The forward step staff take next, with the button text for it. */
export const NEXT_STEP: Partial<
  Record<OrderStatus, { status: OrderStatus; action: string }>
> = {
  placed: { status: 'accepted', action: 'Accept' },
  accepted: { status: 'preparing', action: 'Start preparing' },
  preparing: { status: 'ready', action: 'Mark ready' },
  ready: { status: 'collected', action: 'Collected' },
};

export const ACTIVE_STATUSES: OrderStatus[] = [
  'placed',
  'accepted',
  'preparing',
  'ready',
];

export function canReject(status: OrderStatus) {
  return status === 'placed' || status === 'accepted' || status === 'preparing';
}

export function isFinal(status: OrderStatus) {
  return status === 'collected' || status === 'rejected';
}

const RANK: Record<OrderStatus, number> = {
  placed: 0,
  accepted: 1,
  preparing: 2,
  ready: 3,
  collected: 4,
  rejected: 4,
};

/** True if `status` comes after `than`: older or repeated updates are ignored. */
export function isLaterThan(status: OrderStatus, than: OrderStatus) {
  return RANK[status] > RANK[than];
}
