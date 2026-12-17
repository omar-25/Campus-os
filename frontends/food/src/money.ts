import type { Piasters } from './api';

const egp = new Intl.NumberFormat('en-EG', {
  style: 'currency',
  currency: 'EGP',
});

export function formatMoney(amount: Piasters): string {
  return egp.format(amount / 100);
}

/** "35", "35.5" or "35.50" pounds as piasters; null if it isn't a price. */
export function parsePounds(text: string): Piasters | null {
  const match = /^\s*(\d{1,7})(?:[.,](\d{1,2}))?\s*$/.exec(text);
  if (!match) return null;
  const amount =
    Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return amount > 0 ? amount : null;
}

/** Piasters as the text a price field starts with, e.g. 3550 → "35.50". */
export function toPoundsText(amount: Piasters): string {
  return amount % 100 === 0 ? String(amount / 100) : (amount / 100).toFixed(2);
}
