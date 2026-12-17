import {
  SessionProvider,
  STORAGE_KEY,
  type Role,
  type Session,
} from '@campus-os/web-session';
import { act, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { App, BASENAME } from '../src/App';
import type { Message, Room } from '../src/api';

export const course: Room = {
  _id: '660000000000000000000001',
  name: 'CS425 Chat',
  courseId: 'CS425',
  type: 'course',
  parentRoomId: null,
};

export const subgroup: Room = {
  _id: '660000000000000000000002',
  name: 'Project group',
  courseId: course.courseId,
  type: 'subgroup',
  parentRoomId: course._id,
};

export function message(overrides: Partial<Message> = {}): Message {
  return {
    _id: '660000000000000000000003',
    roomId: course._id,
    senderId: 'another-student',
    content: 'Check the course notes',
    createdAt: '2026-12-17T10:00:00.000Z',
    ...overrides,
  };
}

export function login(
  roles: Role[] = ['student'],
  secondsLeft = 3600,
): Session {
  const exp = Math.floor(Date.now() / 1000) + secondsLeft;
  return {
    accessToken: `header.${btoa(JSON.stringify({ exp }))}.signature`,
    user: {
      id: 'current-student',
      name: 'Sara Ali',
      email: 'sara@university.test',
      roles,
    },
  };
}

export function open(path = '/chat/', session: Session | null = login()) {
  if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  const view = render(
    <StrictMode>
      <SessionProvider>
        <MemoryRouter basename={BASENAME} initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </SessionProvider>
    </StrictMode>,
  );
  return { user: userEvent.setup(), ...view };
}

interface Call {
  method: string;
  path: string;
  authorization: string | null;
  body: unknown;
}

type Reply = [number, unknown] | ((call: Call) => Response | Promise<Response>);
type Route = [string, string, Reply];

export function response(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status });
}

export function gateway(...routes: Route[]) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const location = new URL(url);
      const call = {
        method: init.method ?? 'GET',
        path: location.pathname + location.search,
        authorization: new Headers(init.headers).get('Authorization'),
        body: init.body ? JSON.parse(init.body as string) : undefined,
      };
      calls.push(call);
      const route = routes.find(
        ([method, path]) => method === call.method && path === call.path,
      );
      if (!route) return response(404, { message: 'Unexpected test request' });
      const reply = route[2];
      return typeof reply === 'function' ? reply(call) : response(...reply);
    }),
  );
  return calls;
}

export function directory(
  rooms: Room[] = [course],
  courses = ['CS425'],
  available = courses.includes(course.courseId) ? [course] : [],
): Route[] {
  return [
    [
      'GET',
      '/api/chat/courses/my-courses',
      [200, { studentId: 'current-student', courses }],
    ],
    ['GET', '/api/chat/rooms/my-rooms', [200, rooms]],
    ['GET', '/api/chat/rooms/available', [200, available]],
    ['GET', `/api/chat/rooms/${course._id}/subgroups`, [200, [subgroup]]],
  ];
}

type Listener = (data: never) => unknown;

export class TestSocket {
  connected = false;
  listeners = new Map<string, Set<Listener>>();
  connect = vi.fn(() => this);
  emit = vi.fn<(event: string, data: unknown) => TestSocket>(() => this);
  disconnect = vi.fn(() => {
    this.connected = false;
    return this;
  });
  on(event: string, listener: Listener) {
    const listeners = this.listeners.get(event) ?? new Set<Listener>();
    listeners.add(listener);
    this.listeners.set(event, listeners);
    return this;
  }
  off(event: string, listener: Listener) {
    this.listeners.get(event)?.delete(listener);
    return this;
  }
  timeout() {
    return this;
  }
  emitWithAck = vi.fn(async (event: string, data: unknown) => {
    if (event === 'joinRoom')
      return { success: true, ...(data as { roomId: string }) };
    return { success: true, messageId: 'acknowledged' };
  });
  async receive(event: string, data?: unknown) {
    await act(async () => {
      for (const listener of this.listeners.get(event) ?? [])
        listener(data as never);
    });
  }
  async authenticate() {
    this.connected = true;
    await this.receive('connected', { studentId: 'current-student' });
  }
  async drop(event = 'disconnect') {
    this.connected = false;
    await this.receive(event);
  }
}
