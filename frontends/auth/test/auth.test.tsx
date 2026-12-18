import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';
import type { LoginResult, Role } from '../src/api';
import { App } from '../src/App';
import { leave } from '../src/leave';
import { SessionProvider, tokenExpiry } from '@campus-os/web-session';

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

const started = (resendInSeconds = 60) => ({
  signupId: 'sg1',
  email: 'sara@uni.edu',
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  resendAt: new Date(Date.now() + resendInSeconds * 1000).toISOString(),
});

test('creating an account asks for the emailed code, then signs in', async () => {
  const fetch = server([202, started()], [201, login()]);
  const user = open('/signup');
  await fillSignUp(user);

  expect(
    await screen.findByRole('heading', { name: 'Check your email' }),
  ).toBeVisible();
  expect(screen.getByText('sara@uni.edu')).toBeVisible();
  await user.type(screen.getByLabelText('Verification code'), '12 34-56');

  expect(
    await screen.findByRole('heading', { name: 'Your account' }),
  ).toBeVisible();
  expect(fetch.mock.calls.map(([url]) => url.split('/api')[1])).toEqual([
    '/auth/signup',
    '/auth/signup/verify',
  ]);
  expect(JSON.parse(fetch.mock.calls[1][1].body as string)).toEqual({
    signupId: 'sg1',
    code: '123456',
  });
  expect(localStorage.getItem(STORAGE_KEY)).toContain('sara@uni.edu');
});

test('a wrong code is reported and cleared for another try', async () => {
  server(
    [202, started()],
    [400, { message: "That code isn't right. 4 tries left." }],
  );
  const user = open('/signup');
  await fillSignUp(user);
  const input = await screen.findByLabelText('Verification code');
  await user.type(input, '000000');

  expect(await screen.findByText(/4 tries left/)).toBeVisible();
  await waitFor(() => expect(input).toHaveValue(''));
  expect(input).toBeEnabled();
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
});

test('an expired code locks the boxes until a new code is sent', async () => {
  const fetch = server(
    [202, started(0)],
    [410, { message: 'This code has expired. Send a new one.' }],
    [200, started()],
  );
  const user = open('/signup');
  await fillSignUp(user);
  const input = await screen.findByLabelText('Verification code');
  await user.type(input, '123456');

  expect(await screen.findByText(/expired/)).toBeVisible();
  expect(input).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'send a new code' }));

  expect(await screen.findByText(/New code sent/)).toBeVisible();
  expect(input).toBeEnabled();
  expect(
    screen.getByRole('button', { name: /resend in 1:00|resend in 0:59/ }),
  ).toBeDisabled();
  expect(fetch.mock.calls[2][0]).toMatch(/\/auth\/signup\/resend$/);
});

test('a code requested too soon counts down, then lets the user try again', async () => {
  server([
    429,
    { message: 'We just sent a code to this email.', retryAfter: 2 },
  ]);
  const user = open('/signup');
  await fillSignUp(user);

  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(
    /We just sent a code to this email\. Try again in 0:0[12]\./,
  );
  const button = screen.getByRole('button', { name: /Try again in 0:0[12]/ });
  expect(button).toBeDisabled();

  await waitFor(() => expect(alert).toHaveTextContent('Try again in 0:01'));
  await waitFor(
    () =>
      expect(
        screen.getByRole('button', { name: 'Create account' }),
      ).toBeEnabled(),
    { timeout: 3000 },
  );
  expect(screen.queryByRole('alert')).toBeNull();
});

test('a refused resend counts down on the resend button', async () => {
  server(
    [202, started(0)],
    [429, { message: 'We just sent a code to this email.', retryAfter: 30 }],
  );
  const user = open('/signup');
  await fillSignUp(user);
  await user.click(
    await screen.findByRole('button', { name: 'send a new code' }),
  );

  expect(
    await screen.findByText('We just sent a code to this email.'),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: /resend in 0:(30|29)/ }),
  ).toBeDisabled();
});

test('going back to the details keeps what was typed', async () => {
  server([202, started()]);
  const user = open('/signup');
  await fillSignUp(user);
  await user.click(
    await screen.findByRole('button', { name: 'Change details' }),
  );
  expect(screen.getByLabelText('Full name')).toHaveValue('Sara Ali');
  expect(screen.getByLabelText('University email')).toHaveValue('sara@uni.edu');
});

test('a non-university email is caught before anything is sent', async () => {
  const fetch = server();
  const user = open('/signup');
  await user.type(screen.getByLabelText('Full name'), 'Sara Ali');
  await user.type(screen.getByLabelText('University email'), 'sara@gmail.com');
  await user.type(screen.getByLabelText('Password'), 'password123');
  await user.click(screen.getByRole('button', { name: 'Create account' }));
  expect(screen.getByText(/Use your university email/)).toBeVisible();
  expect(fetch).not.toHaveBeenCalled();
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

const resetStarted = () => ({
  resetId: 'r1',
  email: 'sara@uni.edu',
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  resendAt: new Date(Date.now() + 60_000).toISOString(),
});

test('a forgotten password is reset with an emailed code, then signs in', async () => {
  const fetch = server(
    [202, resetStarted()],
    [200, { resetToken: 't1' }],
    [200, login()],
  );
  const user = open('/signin');
  await user.type(screen.getByLabelText('University email'), 'sara@uni.edu');
  await user.click(screen.getByRole('link', { name: 'Forgot password?' }));

  expect(
    screen.getByRole('heading', { name: 'Reset your password' }),
  ).toBeVisible();
  expect(screen.getByLabelText('University email')).toHaveValue('sara@uni.edu');
  await user.click(screen.getByRole('button', { name: 'Send code' }));

  await user.type(await screen.findByLabelText('Verification code'), '123456');
  const password = await screen.findByLabelText('New password');
  await user.type(password, 'new-password');
  await user.click(screen.getByRole('button', { name: 'Save and sign in' }));

  expect(
    await screen.findByRole('heading', { name: 'Your account' }),
  ).toBeVisible();
  expect(
    fetch.mock.calls.map(([url, init]) => [
      url.split('/api')[1],
      JSON.parse(init.body as string),
    ]),
  ).toEqual([
    ['/auth/password/forgot', { email: 'sara@uni.edu' }],
    ['/auth/password/verify', { resetId: 'r1', code: '123456' }],
    ['/auth/password/reset', { resetToken: 't1', password: 'new-password' }],
  ]);
});

test('an unknown email is reported on the email field', async () => {
  server([404, { message: 'No account uses this email.' }]);
  const user = open('/forgot-password');
  await user.type(screen.getByLabelText('University email'), 'nobody@uni.edu');
  await user.click(screen.getByRole('button', { name: 'Send code' }));
  expect(await screen.findByText('No account uses this email.')).toBeVisible();
  expect(screen.getByLabelText('University email')).toBeInvalid();
});

test('a short new password is caught, and an expired reset starts over', async () => {
  const fetch = server(
    [202, resetStarted()],
    [200, { resetToken: 't1' }],
    [410, { message: 'This reset has expired. Start again.' }],
  );
  const user = open('/forgot-password', undefined);
  await user.type(screen.getByLabelText('University email'), 'sara@uni.edu');
  await user.click(screen.getByRole('button', { name: 'Send code' }));
  await user.type(await screen.findByLabelText('Verification code'), '123456');

  const password = await screen.findByLabelText('New password');
  await user.type(password, 'short');
  await user.click(screen.getByRole('button', { name: 'Save and sign in' }));
  expect(screen.getByText('Use at least 8 characters.')).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(2);

  await user.type(password, '-but-longer');
  await user.click(screen.getByRole('button', { name: 'Save and sign in' }));
  expect(
    await screen.findByRole('heading', { name: 'Reset your password' }),
  ).toBeVisible();
  expect(screen.getByRole('alert')).toHaveTextContent(
    'This reset has expired. Start again.',
  );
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

test('signing in from another frontend goes back to it', async () => {
  const to = vi.spyOn(leave, 'to').mockImplementation(() => {});
  server([200, login()]);
  const user = open('/signin?next=%2Ffood%2Forders');
  await fillSignIn(user);
  await waitFor(() => expect(to).toHaveBeenCalledWith('/food/orders'));
  to.mockRestore();
});

test('the way back survives a detour to sign-up', async () => {
  const to = vi.spyOn(leave, 'to').mockImplementation(() => {});
  server([200, login()]);
  const user = open('/signin?next=%2Ffood%2F');
  await user.click(screen.getByRole('link', { name: 'Create an account' }));
  await user.click(await screen.findByRole('link', { name: 'Sign in' }));
  await fillSignIn(user);
  await waitFor(() => expect(to).toHaveBeenCalledWith('/food/'));
  to.mockRestore();
});

test('a return address on another site is ignored', async () => {
  const to = vi.spyOn(leave, 'to').mockImplementation(() => {});
  server([200, login()]);
  const user = open('/signin?next=%2F%2Fevil.example');
  await fillSignIn(user);
  expect(
    await screen.findByRole('heading', { name: 'Your account' }),
  ).toBeVisible();
  expect(to).not.toHaveBeenCalled();
  to.mockRestore();
});

test('the sidebar links to food for students, staff and admins only', () => {
  open('/', login(['student']));
  expect(screen.getByRole('link', { name: 'Food' })).toHaveAttribute(
    'href',
    '/food/',
  );
});

test('accounts without a food role see no food link', () => {
  open('/', login(['lecturer']));
  expect(screen.queryByRole('link', { name: 'Food' })).not.toBeInTheDocument();
});

test.each<[string, Role[], string, boolean]>([
  ['student-only', ['student'], '/chat/', false],
  ['admin-only', ['admin'], '/chat/manage', true],
  ['combined-role', ['student', 'admin'], '/chat/', true],
])(
  'the Auth sidebar links to Chat for a %s account',
  (_label, roles, destination, manage) => {
    open('/', login(roles));
    expect(screen.getByRole('link', { name: 'Help Hub' })).toHaveAttribute('href', '/help/');
    expect(screen.getByRole('link', { name: 'Chat' })).toHaveAttribute(
      'href',
      destination,
    );
    const group = screen.getByRole('group', { name: 'Chat' });
    expect(group).toHaveClass('nav-children');
    const children = within(group);
    const courseRooms = children.queryByRole('link', { name: 'Course Rooms' });
    if (roles.includes('student')) {
      expect(courseRooms).toHaveAttribute('href', '/chat/rooms');
      expect(courseRooms?.querySelector('svg')).toHaveClass('lucide-messages-square');
    } else {
      expect(courseRooms).not.toBeInTheDocument();
    }
    const management = children.queryByRole('link', { name: 'Manage Rooms' });
    if (manage) expect(management).toHaveAttribute('href', '/chat/manage');
    else expect(management).not.toBeInTheDocument();
  },
);
