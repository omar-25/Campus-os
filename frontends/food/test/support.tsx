import type { Role, Session } from '@campus-os/web-session';
import { SessionProvider } from '@campus-os/web-session';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import type { MenuItem, Order, ShopWithMenu } from '../src/api';
import { App } from '../src/App';

export const STORAGE_KEY = 'campus-os.session';

function token(secondsLeft = 3600) {
  const exp = Math.floor(Date.now() / 1000) + secondsLeft;
  return `h.${btoa(JSON.stringify({ exp }))}.s`;
}

export function login(roles: Role[] = ['student'], id = 'me'): Session {
  return {
    accessToken: token(),
    user: { id, name: 'Sara Ali', email: 'sara@uni.edu', roles },
  };
}

export interface Call {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
}

type Reply =
  | [status: number, body?: unknown]
  | Error
  | ((call: Call, signal?: AbortSignal) => Response | Promise<Response>);

type Route = [method: string, path: RegExp | string, reply: Reply | Reply[]];

/**
 * A fake gateway. Each route answers matching requests. An Error stands for
 * a network failure. Returns every call made, in order.
 *
 * A list of replies is a sequence. For a change (POST, PATCH, ...) the
 * next reply answers each call. For a read (GET) the reply moves on only
 * after a change was made, like real data: StrictMode loads every page twice,
 * so counting reads would skip ahead. The last reply repeats.
 */
export function gateway(...routes: Route[]) {
  const calls: Call[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = url.replace(/^.*\/api/, '');
    const method = init.method ?? 'GET';
    const call: Call = {
      method,
      path,
      headers: (init.headers ?? {}) as Record<string, string>,
      body: init.body ? JSON.parse(init.body as string) : undefined,
    };
    const changesBefore = calls.filter((c) => c.method !== 'GET').length;
    const route = routes.find(([m, p]) => m === method && matches(p, path));
    const sameRouteBefore = calls.filter(
      (c) => route && c.method === method && matches(route[1], c.path),
    ).length;
    calls.push(call);
    if (!route) throw new Error(`unexpected request: ${method} ${path}`);
    const replies = route[2];
    let reply: Reply;
    if (Array.isArray(replies) && !isStatusReply(replies)) {
      const step = method === 'GET' ? changesBefore : sameRouteBefore;
      reply = (replies as Reply[])[Math.min(step, replies.length - 1)];
    } else {
      reply = replies as Reply;
    }
    if (reply instanceof Error) throw new TypeError('Failed to fetch');
    if (typeof reply === 'function')
      return reply(call, init.signal ?? undefined);
    const [status, body] = reply;
    return new Response(body === undefined ? null : JSON.stringify(body), {
      status,
    });
  });
  vi.stubGlobal('fetch', fetch);
  return calls;
}

function matches(path: RegExp | string, actual: string) {
  return typeof path === 'string' ? path === actual : path.test(actual);
}

function isStatusReply(value: unknown[]): boolean {
  return typeof value[0] === 'number';
}

/**
 * A Server-Sent Events response that sends `chunks` as they are pushed, and
 * stays open until the request is aborted or `end()` is called.
 */
export function eventStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const pending: string[] = [];
  const encoder = new TextEncoder();
  const stream = {
    respond: (_call: Call, signal?: AbortSignal) => {
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          controller = c;
          for (const chunk of pending.splice(0))
            c.enqueue(encoder.encode(chunk));
          signal?.addEventListener('abort', () => {
            try {
              c.error(new DOMException('Aborted', 'AbortError'));
            } catch {
              // already closed
            }
          });
        },
      });
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    },
    push(chunk: string) {
      if (controller) controller.enqueue(encoder.encode(chunk));
      else pending.push(chunk);
    },
    status(orderId: string, status: string, reason: string | null = null) {
      stream.push(
        `event: status\nid: ${orderId}:${status}\ndata: ${JSON.stringify({
          orderId,
          status,
          at: '2026-12-17T10:00:00.000Z',
          reason,
        })}\n\n`,
      );
    },
    end() {
      controller.close();
    },
  };
  return stream;
}

export function open(path: string, session: Session | null = login()) {
  if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  // StrictMode as in main.tsx: it mounts everything twice, which catches
  // effects that don't clean up or set up again properly.
  render(
    <StrictMode>
      <SessionProvider>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </SessionProvider>
    </StrictMode>,
  );
  return userEvent.setup();
}

export const SHOP_ID = '650000000000000000000001';
export const SHAWARMA_ID = '650000000000000000000011';
export const TEA_ID = '650000000000000000000012';
export const ORDER_ID = '650000000000000000000021';

export function menuItem(overrides: Partial<MenuItem> = {}): MenuItem {
  return {
    id: SHAWARMA_ID,
    shopId: SHOP_ID,
    name: 'Chicken shawarma',
    description: 'With garlic sauce',
    available: true,
    price: 3000,
    regularPrice: 3500,
    onOffer: true,
    offerEndsAt: null,
    ...overrides,
  };
}

export function shop(overrides: Partial<ShopWithMenu> = {}): ShopWithMenu {
  return {
    id: SHOP_ID,
    name: 'Main Cafeteria',
    location: 'Building B',
    isOpen: true,
    staffIds: ['staff-1'],
    menu: [
      menuItem(),
      menuItem({
        id: TEA_ID,
        name: 'Tea',
        description: '',
        price: 1000,
        regularPrice: 1000,
        onOffer: false,
      }),
    ],
    ...overrides,
  };
}

export function order(overrides: Partial<Order> = {}): Order {
  return {
    id: ORDER_ID,
    checkoutId: 'c1',
    studentId: 'me',
    shopId: SHOP_ID,
    shopName: 'Main Cafeteria',
    lines: [
      {
        itemId: SHAWARMA_ID,
        name: 'Chicken shawarma',
        unitPrice: 3000,
        quantity: 2,
      },
    ],
    total: 6000,
    status: 'placed',
    pickupCode: 'K7QM',
    history: [
      { status: 'placed', at: '2026-12-17T09:58:00.000Z', reason: null },
    ],
    createdAt: '2026-12-17T09:58:00.000Z',
    ...overrides,
  };
}
