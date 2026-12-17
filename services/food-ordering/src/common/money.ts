/**
 * Prices are whole piasters (1 EGP = 100 piasters), so totals never pick up
 * floating-point rounding errors.
 */
export type Piasters = number;

export const MAX_PRICE: Piasters = 1_000_000;

export function isPiasters(value: unknown): value is Piasters {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

export function multiply(price: Piasters, quantity: number): Piasters {
  return price * quantity;
}

export function sum(amounts: Piasters[]): Piasters {
  return amounts.reduce((total, amount) => total + amount, 0);
}
