import {
  SessionProvider,
  STORAGE_KEY,
  type Role,
  type Session,
} from '@campus-os/web-session';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { App } from '../src/App';

export function login(roles: Role[] = ['student']): Session {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return {
    accessToken: 'test.' + btoa(JSON.stringify({ exp })) + '.signature',
    user: { id: 'student-1', name: 'Sara Ali', email: 'sara@uni.edu', roles },
  };
}

export function open(path = '/', session: Session | null = login()) {
  if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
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

interface Call {
  method: string;
  path: string;
  query: string;
  headers: Record<string, string>;
  body: unknown;
}

export function gateway(
  reply: (
    call: Call,
    signal?: AbortSignal | null,
  ) => [number, unknown?] | Promise<[number, unknown?]>,
) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const address = new URL(url);
      const request = {
        method: init.method ?? 'GET',
        path: address.pathname,
        query: address.search,
        headers: (init.headers ?? {}) as Record<string, string>,
        body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
      };
      calls.push(request);
      const [status, body] = await reply(request, init.signal);
      return new Response(body === undefined ? null : JSON.stringify(body), {
        status,
      });
    }),
  );
  return calls;
}
