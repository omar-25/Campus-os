export enum OrderStatus {
  PLACED = 'placed',
  ACCEPTED = 'accepted',
  PREPARING = 'preparing',
  READY = 'ready',
  COLLECTED = 'collected',
  /** The shop cannot fulfil the order. Refunds are out of scope. */
  REJECTED = 'rejected',
}

/**
 * Every allowed status change. Status only moves forward, and only the shop
 * moves it: students cannot cancel.
 */
export const TRANSITIONS: Readonly<
  Record<OrderStatus, readonly OrderStatus[]>
> = {
  [OrderStatus.PLACED]: [OrderStatus.ACCEPTED, OrderStatus.REJECTED],
  [OrderStatus.ACCEPTED]: [OrderStatus.PREPARING, OrderStatus.REJECTED],
  [OrderStatus.PREPARING]: [OrderStatus.READY, OrderStatus.REJECTED],
  [OrderStatus.READY]: [OrderStatus.COLLECTED],
  [OrderStatus.COLLECTED]: [],
  [OrderStatus.REJECTED]: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function isFinal(status: OrderStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

/** Position along the flow, used to drop stale updates. */
const STEP: Record<OrderStatus, number> = {
  [OrderStatus.PLACED]: 0,
  [OrderStatus.ACCEPTED]: 1,
  [OrderStatus.PREPARING]: 2,
  [OrderStatus.READY]: 3,
  [OrderStatus.COLLECTED]: 4,
  [OrderStatus.REJECTED]: 4,
};

export function isLaterThan(status: OrderStatus, other: OrderStatus): boolean {
  return STEP[status] > STEP[other];
}
