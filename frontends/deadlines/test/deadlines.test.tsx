import { STORAGE_KEY } from '@campus-os/web-session';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { Deadline, DeadlineInput } from '../src/api';
import { leave } from '../src/leave';
import { gateway, login, open } from './support';

function upcoming(overrides: Partial<Deadline> = {}): Deadline {
  return {
    id: '650000000000000000000001',
    title: 'Networks exam',
    course: 'CS310',
    kind: 'exam',
    dueAt: new Date(Date.now() + 3_600_000).toISOString(),
    completedAt: null,
    reminderRaisedAt: new Date().toISOString(),
    ...overrides,
  };
}

it('sends signed-out visitors to Campus OS sign-in with a return path', async () => {
  const redirect = vi.spyOn(leave, 'to').mockImplementation(() => {});
  const calls = gateway(() => [200, []]);
  open('/?from=account', null);

  await waitFor(() =>
    expect(redirect).toHaveBeenCalledWith(
      '/signin?next=%2Fdeadlines%2F%3Ffrom%3Daccount',
    ),
  );
  expect(calls).toHaveLength(0);
});

it('loads only through the gateway, shows reminders, and completes a deadline', async () => {
  let deadline = upcoming();
  const calls = gateway(({ method, path, body }) => {
    if (method === 'GET' && path === '/api/deadlines') return [200, [deadline]];
    if (
      method === 'PATCH' &&
      path === '/api/deadlines/' + deadline.id + '/completion'
    ) {
      expect(body).toEqual({ completed: true });
      deadline = { ...deadline, completedAt: new Date().toISOString() };
      return [200, deadline];
    }
    return [404];
  });
  const session = login();
  const user = open('/', session);

  expect(
    await screen.findByRole('list', { name: 'Deadline reminders' }),
  ).toHaveTextContent('Networks exam');
  expect(calls[0]?.headers.Authorization).toBe('Bearer ' + session.accessToken);
  expect(screen.getByRole('link', { name: 'Your account' })).toHaveAttribute(
    'href',
    '/',
  );
  expect(screen.getByRole('link', { name: 'Food' })).toHaveAttribute(
    'href',
    '/food/',
  );
  expect(screen.getByRole('group', { name: 'Deadlines' })).toHaveTextContent(
    'My deadlines',
  );
  expect(
    screen.queryByRole('link', { name: 'Accounts' }),
  ).not.toBeInTheDocument();

  await user.click(
    screen.getByRole('checkbox', { name: 'Mark Networks exam done' }),
  );
  expect(
    await screen.findByRole('checkbox', {
      name: 'Mark Networks exam unfinished',
    }),
  ).toBeChecked();
  expect(
    screen.queryByRole('list', { name: 'Deadline reminders' }),
  ).not.toBeInTheDocument();
});

it('adds a deadline and refreshes the list', async () => {
  const records: Deadline[] = [];
  const calls = gateway(({ method, path, body }) => {
    if (path !== '/api/deadlines') return [404];
    if (method === 'GET') return [200, records];
    if (method === 'POST') {
      const record = upcoming({
        ...(body as DeadlineInput),
        reminderRaisedAt: null,
      });
      records.push(record);
      return [201, record];
    }
    return [405];
  });
  const user = open();

  await user.click(await screen.findByRole('button', { name: 'Add deadline' }));
  const dialog = screen.getByRole('dialog', { name: 'Add deadline' });
  await user.type(within(dialog).getByLabelText('Title'), 'Security lab');
  await user.type(within(dialog).getByLabelText('Course'), 'CS425');
  const future = new Date(Date.now() + 86_400_000);
  const local = new Date(future.getTime() - future.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
  fireEvent.change(within(dialog).getByLabelText('Due date and time'), {
    target: { value: local },
  });
  await user.click(
    within(dialog).getByRole('button', { name: 'Save deadline' }),
  );

  expect(await screen.findByText('Security lab')).toBeInTheDocument();
  expect(calls.find((call) => call.method === 'POST')?.body).toMatchObject({
    title: 'Security lab',
    course: 'CS425',
    kind: 'assignment',
  });
});

it('shows a service error and retries when the gateway is available again', async () => {
  let unavailable = true;
  gateway(() =>
    unavailable ? [503, { message: 'internal detail' }] : [200, [upcoming()]],
  );
  const user = open();

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Deadlines are unavailable',
  );
  unavailable = false;
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(
    await screen.findByRole('checkbox', { name: 'Mark Networks exam done' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('hides the student tracker from admins without a student role', () => {
  const calls = gateway(() => [200, []]);
  open('/', login(['admin']));

  expect(
    screen.getByText('Deadline tracking is available to students.'),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: 'Deadlines' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Food' })).toHaveAttribute(
    'href',
    '/food/',
  );
  expect(screen.getByRole('link', { name: 'Accounts' })).toHaveAttribute(
    'href',
    '/accounts',
  );
  expect(calls).toHaveLength(0);
});

it('ends the shared session when the gateway rejects the token', async () => {
  const redirect = vi.spyOn(leave, 'to').mockImplementation(() => {});
  gateway(() => [401]);
  open();

  await waitFor(() =>
    expect(redirect).toHaveBeenCalledWith('/signin?next=%2Fdeadlines%2F'),
  );
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
});
