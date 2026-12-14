import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';
import type { LoginResult, Role } from '../src/api';
import { App } from '../src/App';
import { SessionProvider, tokenExpiry } from '../src/session';

const STORAGE_KEY = 'campus-os.session';

function token(secondsLeft = 3600) {
  const exp = Math.floor(Date.now() / 1000) + secondsLeft;
  return `h.${btoa(JSON.stringify({ exp }))}.s`;
}

function login(roles: Role[] = ['student'], secondsLeft?: number): LoginResult {
  return {
    accessToken: token(secondsLeft),
    user: { id: 'me', name: 'Sara Ali', email: 'sara@uni.edu', roles },
  };
}

type Reply = [status: number, body: unknown];

/** Replies to requests in order. An Error stands for a network failure. */
function server(...replies: (Reply | Error)[]) {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => {
    const reply = replies.shift();
    if (!reply) throw new Error('unexpected request');
    if (reply instanceof Error) throw reply;
    return new Response(JSON.stringify(reply[1]), { status: reply[0] });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function open(path: string, stored?: LoginResult) {
  if (stored) localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  render(
    <SessionProvider>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </SessionProvider>,
  );
  return userEvent.setup();
}

async function fillSignIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('University email'), 'sara@uni.edu');
  await user.type(screen.getByLabelText('Password'), 'password123');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

async function fillSignUp(
  user: ReturnType<typeof userEvent.setup>,
  name = 'Sara Ali',
  password = 'password123',
) {
  await user.type(screen.getByLabelText('Full name'), name);
  await user.type(screen.getByLabelText('University email'), 'sara@uni.edu');
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Create account' }));
}

test('signing in opens the account and keeps the session', async () => {
  const fetch = server([200, login()]);
  const user = open('/');
  await fillSignIn(user);

  expect(
    await screen.findByRole('heading', { name: 'Your account' }),
  ).toBeVisible();
  const [url, init] = fetch.mock.calls[0];
  expect(url).toMatch(/\/api\/auth\/login$/);
  expect(JSON.parse(init.body as string)).toEqual({
    email: 'sara@uni.edu',
    password: 'password123',
  });
  expect(localStorage.getItem(STORAGE_KEY)).toContain('sara@uni.edu');
});

test.each<[string, Reply | Error, RegExp]>([
  ['wrong password', [401, { message: 'Invalid credentials' }], /do not match/],
  ['service down', [503, { message: 'Auth service down' }], /having a problem/],
  ['no connection', new TypeError('failed'), /can't reach Campus OS/],
])('sign-in error: %s', async (_name, reply, text) => {
  server(reply);
  const user = open('/signin');
  await fillSignIn(user);
  expect(await screen.findByRole('alert')).toHaveTextContent(text);
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
});

test('creating an account signs the new user in', async () => {
  const fetch = server([201, login().user], [200, login()]);
  const user = open('/signup');
  await fillSignUp(user);
  expect(
    await screen.findByRole('heading', { name: 'Your account' }),
  ).toBeVisible();
  expect(fetch.mock.calls.map(([url]) => url.split('/api')[1])).toEqual([
    '/auth/signup',
    '/auth/login',
  ]);
});

test('short values are caught before anything is sent', async () => {
  const fetch = server();
  const user = open('/signup');
  await fillSignUp(user, ' Al ', 'short');
  expect(screen.getByText('Enter at least 3 characters.')).toBeVisible();
  expect(screen.getByLabelText('Password')).toBeInvalid();
  expect(fetch).not.toHaveBeenCalled();
});

test('a taken email is reported on the email field', async () => {
  server([409, { message: 'Email already registered' }]);
  const user = open('/signup');
  await fillSignUp(user);
  expect(
    await screen.findByText('This email already has an account.'),
  ).toBeVisible();
});

test('a failed automatic sign-in does not look like a failed sign-up', async () => {
  server([201, login().user], new TypeError('failed'));
  const user = open('/signup');
  await fillSignUp(user);
  expect(
    await screen.findByRole('heading', { name: 'Account created' }),
  ).toBeVisible();
});

test('an expired stored session asks to sign in again', () => {
  open('/', login(['student'], -10));
  expect(screen.getByRole('status')).toHaveTextContent(/session expired/i);
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
});

test('an unreadable token counts as expired', () => {
  expect(tokenExpiry('nonsense')).toBe(0);
});

test('signing out clears the session without calling it expired', async () => {
  const user = open('/', login());
  await user.click(screen.getAllByRole('button', { name: 'Sign out' })[0]);
  expect(screen.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  expect(screen.queryByRole('status')).toBeNull();
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
});

test('only admins reach the accounts page', () => {
  open('/accounts', login(['student']));
  expect(screen.getByRole('heading', { name: 'Your account' })).toBeVisible();
  expect(screen.queryByRole('link', { name: /Accounts/ })).toBeNull();
});

const omar = { id: 'o1', name: 'Omar', email: 'omar@uni.edu' };

async function findOmar(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/Find an account/), omar.email);
  await user.click(screen.getByRole('button', { name: 'Find account' }));
  await screen.findByText('Omar');
}

test('an admin finds an account, then adds and removes a role', async () => {
  const fetch = server(
    [200, { ...omar, roles: ['student'] }],
    [200, { ...omar, roles: ['student', 'lecturer'] }],
    [200, { ...omar, roles: ['lecturer'] }],
  );
  const admin = login(['student', 'admin']);
  const user = open('/accounts', admin);
  await findOmar(user);
  // A user's only role can't be removed, so there is no button for it.
  expect(screen.queryByRole('button', { name: 'Remove Student' })).toBeNull();

  await user.selectOptions(screen.getByLabelText('Add a role'), 'lecturer');
  await user.click(
    await screen.findByRole('button', { name: 'Remove Student' }),
  );
  expect(await screen.findByText(/Omar is no longer Student/)).toBeVisible();

  expect(
    fetch.mock.calls.map(([url, init]) => [init.method, url.split('/api')[1]]),
  ).toEqual([
    ['GET', '/auth/users?email=omar%40uni.edu'],
    ['POST', '/auth/users/o1/roles'],
    ['DELETE', '/auth/users/o1/roles/student'],
  ]);
  for (const [, init] of fetch.mock.calls) {
    expect(init.headers).toMatchObject({
      Authorization: `Bearer ${admin.accessToken}`,
    });
  }
});

test('an admin cannot remove their own admin role', async () => {
  const admin = login(['student', 'admin']);
  server([200, { ...omar, id: 'me', roles: ['student', 'admin'] }]);
  const user = open('/accounts', admin);
  await findOmar(user);
  expect(screen.getByRole('button', { name: 'Remove Student' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Remove Admin' })).toBeNull();
});

test('a rejected token ends the session', async () => {
  server([401, { message: 'Invalid or expired token' }]);
  const user = open('/accounts', login(['admin']));
  await user.type(screen.getByLabelText(/Find an account/), omar.email);
  await user.click(screen.getByRole('button', { name: 'Find account' }));
  await waitFor(() =>
    expect(screen.getByText(/Your session expired/)).toBeVisible(),
  );
});

test('an unknown email shows the message from the service', async () => {
  server([404, { message: 'User not found' }]);
  const user = open('/accounts', login(['admin']));
  await user.type(screen.getByLabelText(/Find an account/), omar.email);
  await user.click(screen.getByRole('button', { name: 'Find account' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('User not found');
});
