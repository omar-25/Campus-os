import { describe, expect, test } from 'vitest';
import { formatMoney, parsePounds, toPoundsText } from '../src/money';
import { EventStreamParser } from '../src/order-stream';
import { applyUpdate } from '../src/pages/OrderPage';
import { order } from './support';

describe('EventStreamParser', () => {
  test('reads events split across chunks at any point', () => {
    const parser = new EventStreamParser();
    const text =
      'event: status\r\nid: a:placed\r\ndata: {"status":"placed"}\r\n\r\n' +
      ': ping\n\n' +
      'event: status\ndata: {"status":\ndata: "accepted"}\n\n';
    const events = [];
    // One character at a time: the worst case for a network stream.
    for (const char of text) events.push(...parser.push(char));

    expect(events).toEqual([
      { event: 'status', data: '{"status":"placed"}', id: 'a:placed' },
      { event: 'status', data: '{"status":\n"accepted"}', id: 'a:placed' },
    ]);
  });

  test('skips heartbeats and waits for the blank line', () => {
    const parser = new EventStreamParser();
    expect(parser.push(': ping\n\n')).toEqual([]);
    expect(parser.push('data: x\n')).toEqual([]);
    expect(parser.push('\n')).toEqual([
      { event: 'message', data: 'x', id: undefined },
    ]);
  });
});

describe('money', () => {
  test('formats piasters as pounds', () => {
    expect(formatMoney(3550)).toMatch(/EGP\s?35\.50/);
  });

  test('parses what staff type into piasters', () => {
    expect(parsePounds('35')).toBe(3500);
    expect(parsePounds('35.5')).toBe(3550);
    expect(parsePounds(' 35,05 ')).toBe(3505);
    expect(parsePounds('0')).toBeNull();
    expect(parsePounds('35.555')).toBeNull();
    expect(parsePounds('-3')).toBeNull();
    expect(parsePounds('abc')).toBeNull();
    expect(toPoundsText(3500)).toBe('35');
    expect(toPoundsText(3550)).toBe('35.50');
  });
});

describe('applyUpdate', () => {
  const update = (status: 'placed' | 'accepted' | 'ready') => ({
    orderId: 'o',
    status,
    at: '2026-12-17T10:00:00.000Z',
    reason: null,
  });

  test('moves the order forward and records the step', () => {
    const next = applyUpdate(order(), update('accepted'));
    expect(next.status).toBe('accepted');
    expect(next.history.map((h) => h.status)).toEqual(['placed', 'accepted']);
  });

  test('ignores repeated or older updates, e.g. after reconnecting', () => {
    const ready = order({ status: 'ready' });
    expect(applyUpdate(ready, update('ready'))).toBe(ready);
    expect(applyUpdate(ready, update('accepted'))).toBe(ready);
  });
});
