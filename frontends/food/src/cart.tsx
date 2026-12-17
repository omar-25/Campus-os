import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { MenuItem, Piasters, Shop } from './api';

/** Per user, so a cart never carries over to whoever signs in next. */
const storageKey = (userId: string) => `campus-os.food.cart.${userId}`;

/** Same limits as the service's checkout validation. */
export const MAX_QUANTITY = 20;
export const MAX_LINES = 30;

export interface CartLine {
  itemId: string;
  name: string;
  /** The price shown when it was added. The service sets the real one. */
  price: Piasters;
  quantity: number;
}

export interface Cart {
  shopId: string;
  shopName: string;
  lines: CartLine[];
  /**
   * Idempotency-Key for paying this exact cart. Kept across retries and page
   * reloads, so a payment that may have gone through is never repeated;
   * replaced whenever the cart changes or a payment attempt ends.
   */
  checkoutKey: string;
}

function readStored(userId: string): Cart | null {
  try {
    const cart = JSON.parse(
      sessionStorage.getItem(storageKey(userId)) ?? 'null',
    );
    return cart?.shopId && Array.isArray(cart.lines) && cart.checkoutKey
      ? cart
      : null;
  } catch {
    return null;
  }
}

const newKey = () => crypto.randomUUID();

interface CartValue {
  cart: Cart | null;
  count: number;
  total: Piasters;
  /** False when the cart holds another shop's items: replace() first. */
  add: (shop: Pick<Shop, 'id' | 'name'>, item: MenuItem) => boolean;
  replace: (shop: Pick<Shop, 'id' | 'name'>, item: MenuItem) => void;
  setQuantity: (itemId: string, quantity: number) => void;
  /** Call after a payment attempt fails, so the next one is a new attempt. */
  renewKey: () => void;
  clear: () => void;
}

const CartContext = createContext<CartValue | null>(null);

export function CartProvider({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  const [cart, setCart] = useState<Cart | null>(() => readStored(userId));

  useEffect(() => {
    if (cart?.lines.length) {
      sessionStorage.setItem(storageKey(userId), JSON.stringify(cart));
    } else {
      sessionStorage.removeItem(storageKey(userId));
    }
  }, [cart, userId]);

  const change = useCallback(
    (update: (cart: Cart | null) => Cart | null) =>
      setCart((current) => {
        const next = update(current);
        if (!next?.lines.length) return null;
        return next === current ? current : { ...next, checkoutKey: newKey() };
      }),
    [],
  );

  const replace = useCallback(
    (shop: Pick<Shop, 'id' | 'name'>, item: MenuItem) =>
      change(() => ({
        shopId: shop.id,
        shopName: shop.name,
        lines: [line(item, 1)],
        checkoutKey: '',
      })),
    [change],
  );

  const value = useMemo<CartValue>(() => {
    const lines = cart?.lines ?? [];
    return {
      cart,
      count: lines.reduce((n, l) => n + l.quantity, 0),
      total: lines.reduce((sum, l) => sum + l.price * l.quantity, 0),
      add: (shop, item) => {
        if (cart && cart.shopId !== shop.id) return false;
        change((current) => {
          const base = current ?? {
            shopId: shop.id,
            shopName: shop.name,
            lines: [],
            checkoutKey: '',
          };
          const existing = base.lines.find((l) => l.itemId === item.id);
          if (existing) {
            if (existing.quantity >= MAX_QUANTITY) return current;
            return {
              ...base,
              lines: base.lines.map((l) =>
                l === existing ? { ...l, quantity: l.quantity + 1 } : l,
              ),
            };
          }
          if (base.lines.length >= MAX_LINES) return current;
          return { ...base, lines: [...base.lines, line(item, 1)] };
        });
        return true;
      },
      replace,
      setQuantity: (itemId, quantity) =>
        change((current) =>
          current
            ? {
                ...current,
                lines: current.lines
                  .map((l) =>
                    l.itemId === itemId
                      ? { ...l, quantity: Math.min(quantity, MAX_QUANTITY) }
                      : l,
                  )
                  .filter((l) => l.quantity > 0),
              }
            : current,
        ),
      renewKey: () =>
        setCart((current) => current && { ...current, checkoutKey: newKey() }),
      clear: () => setCart(null),
    };
  }, [cart, change, replace]);

  return <CartContext value={value}>{children}</CartContext>;
}

function line(item: MenuItem, quantity: number): CartLine {
  return { itemId: item.id, name: item.name, price: item.price, quantity };
}

export function useCart(): CartValue {
  const value = useContext(CartContext);
  if (!value) throw new Error('useCart needs a CartProvider');
  return value;
}
