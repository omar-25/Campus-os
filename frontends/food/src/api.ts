import type { Role } from '@campus-os/web-session';

/** Amounts are whole piasters (100 = EGP 1), as the food service sends them. */
export type Piasters = number;

export interface Shop {
  id: string;
  name: string;
  location: string;
  isOpen: boolean;
  staffIds: string[];
}

export interface MenuItem {
  id: string;
  shopId: string;
  name: string;
  description: string;
  available: boolean;
  /** What a student pays now: the offer price while an offer runs. */
  price: Piasters;
  regularPrice: Piasters;
  onOffer: boolean;
  offerEndsAt: string | null;
}

export interface ShopWithMenu extends Shop {
  menu: MenuItem[];
}

export const ORDER_STATUSES = [
  'placed',
  'accepted',
  'preparing',
  'ready',
  'collected',
  'rejected',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface StatusChange {
  status: OrderStatus;
  at: string;
  by?: string;
  reason: string | null;
}

export interface Order {
  id: string;
  checkoutId: string;
  studentId: string;
  shopId: string;
  shopName: string;
  lines: {
    itemId: string;
    name: string;
    unitPrice: Piasters;
    quantity: number;
  }[];
  total: Piasters;
  status: OrderStatus;
  pickupCode: string;
  history: StatusChange[];
  createdAt: string;
}

export interface Checkout {
  checkoutId: string;
  status: 'pending' | 'succeeded' | 'failed';
  total: Piasters;
  failureReason: string | null;
  orderId: string | null;
}

export interface MenuItemInput {
  name: string;
  description: string;
  price: Piasters;
  available: boolean;
  offer: { price: Piasters; endsAt: string | null } | null;
}

export interface CampusUser {
  id: string;
  name: string;
  email: string;
  roles: Role[];
}

/** `status` is 0 when no response arrived. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const BASE_URL =
  import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api';

interface RequestOptions {
  body?: unknown;
  token: string;
  headers?: Record<string, string>;
}

async function request<T>(
  method: string,
  path: string,
  { body, token, headers = {} }: RequestOptions,
): Promise<T> {
  const allHeaders: Record<string, string> = {
    ...headers,
    Authorization: `Bearer ${token}`,
  };
  if (body !== undefined) allHeaders['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: allHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      0,
      "We can't reach Campus OS. Check your connection and try again.",
    );
  }

  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (response.ok) return data as T;

  if (response.status === 503) {
    throw new ApiError(
      503,
      'Food ordering is not available right now. Try again in a few minutes.',
    );
  }
  if (response.status >= 500 && response.status !== 502) {
    throw new ApiError(
      response.status,
      'Campus OS is having a problem. Try again in a few minutes.',
    );
  }
  // NestJS sends a string, or a list of strings when validation fails.
  const message = [data?.message ?? 'Something went wrong. Try again.'].flat();
  throw new ApiError(response.status, message.join('. '));
}

const id = encodeURIComponent;

export const api = {
  listShops: (token: string) =>
    request<Shop[]>('GET', '/food/shops', { token }),

  listMyShops: (token: string) =>
    request<Shop[]>('GET', '/food/shops/mine', { token }),

  getShop: (shopId: string, token: string) =>
    request<ShopWithMenu>('GET', `/food/shops/${id(shopId)}`, { token }),

  createShop: (body: { name: string; location: string }, token: string) =>
    request<Shop>('POST', '/food/shops', { body, token }),

  updateShop: (
    shopId: string,
    body: Partial<Pick<Shop, 'name' | 'location' | 'isOpen'>>,
    token: string,
  ) => request<Shop>('PATCH', `/food/shops/${id(shopId)}`, { body, token }),

  setStaff: (shopId: string, staffIds: string[], token: string) =>
    request<Shop>('PUT', `/food/shops/${id(shopId)}/staff`, {
      body: { staffIds },
      token,
    }),

  addMenuItem: (shopId: string, body: MenuItemInput, token: string) =>
    request<unknown>('POST', `/food/shops/${id(shopId)}/menu`, { body, token }),

  updateMenuItem: (
    shopId: string,
    itemId: string,
    body: Partial<MenuItemInput>,
    token: string,
  ) =>
    request<unknown>('PATCH', `/food/shops/${id(shopId)}/menu/${id(itemId)}`, {
      body,
      token,
    }),

  deleteMenuItem: (shopId: string, itemId: string, token: string) =>
    request<void>('DELETE', `/food/shops/${id(shopId)}/menu/${id(itemId)}`, {
      token,
    }),

  /**
   * Resend the same `idempotencyKey` when retrying a cart, so it can never be
   * paid twice; use a new one for a new attempt.
   */
  startCheckout: (
    body: {
      shopId: string;
      items: { itemId: string; quantity: number }[];
      paymentMethod: string;
    },
    idempotencyKey: string,
    token: string,
  ) =>
    request<Checkout>('POST', '/food/checkouts', {
      body,
      token,
      headers: { 'Idempotency-Key': idempotencyKey },
    }),

  getCheckout: (checkoutId: string, token: string) =>
    request<Checkout>('GET', `/food/checkouts/${id(checkoutId)}`, { token }),

  listMyOrders: (token: string) =>
    request<Order[]>('GET', '/food/orders/mine', { token }),

  getOrder: (orderId: string, token: string) =>
    request<Order>('GET', `/food/orders/${id(orderId)}`, { token }),

  listShopOrders: (shopId: string, statuses: OrderStatus[], token: string) =>
    request<Order[]>(
      'GET',
      `/food/shops/${id(shopId)}/orders?status=${statuses.join(',')}`,
      { token },
    ),

  changeOrderStatus: (
    orderId: string,
    status: OrderStatus,
    reason: string | undefined,
    token: string,
  ) =>
    request<Order>('PATCH', `/food/orders/${id(orderId)}/status`, {
      body: reason ? { status, reason } : { status },
      token,
    }),

  /** Auth service, admins only: used to add restaurant staff by email. */
  findUser: (email: string, token: string) =>
    request<CampusUser>('GET', `/auth/users?email=${id(email)}`, { token }),

  /** Auth service, admins only: names for user IDs. Unknown IDs are left out. */
  lookupUsers: (ids: string[], token: string) =>
    request<CampusUser[]>(
      'GET',
      `/auth/users/lookup?ids=${ids.map(id).join(',')}`,
      {
        token,
      },
    ),
};
