import {
  canTransition,
  isFinal,
  OrderStatus,
  TRANSITIONS,
} from './order-status.js';

const { PLACED, ACCEPTED, PREPARING, READY, COLLECTED, REJECTED } = OrderStatus;

describe('order status machine', () => {
  it('follows placed → accepted → preparing → ready → collected', () => {
    const path = [PLACED, ACCEPTED, PREPARING, READY, COLLECTED];
    for (let i = 0; i < path.length - 1; i++) {
      expect(canTransition(path[i], path[i + 1])).toBe(true);
    }
  });

  it.each([PLACED, ACCEPTED, PREPARING])(
    'allows rejecting a %s order',
    (from) => {
      expect(canTransition(from, REJECTED)).toBe(true);
    },
  );

  it('never moves backwards, skips or stays put', () => {
    expect(canTransition(ACCEPTED, PLACED)).toBe(false);
    expect(canTransition(PLACED, READY)).toBe(false);
    expect(canTransition(READY, REJECTED)).toBe(false);
    for (const status of Object.values(OrderStatus)) {
      expect(canTransition(status, status)).toBe(false);
    }
  });

  it('ends at collected or rejected', () => {
    expect(isFinal(COLLECTED)).toBe(true);
    expect(isFinal(REJECTED)).toBe(true);
    expect(TRANSITIONS[COLLECTED]).toEqual([]);
    expect(TRANSITIONS[REJECTED]).toEqual([]);
  });
});
