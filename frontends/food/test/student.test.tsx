import { screen, waitFor, within } from '@testing-library/react';
import type { Role } from '@campus-os/web-session';
import { expect, test, vi } from 'vitest';
import { leave } from '../src/leave';
import {
  eventStream,
  gateway,
  login,
  open,
  order,
  ORDER_ID,
  shop,
  SHAWARMA_ID,
  SHOP_ID,
  TEA_ID,
} from './support';

const UUID = /^[0-9a-f-]{36}$/;

test('signed-out visitors are sent to sign in, and back here afterwards', async () => {
  const to = vi.spyOn(leave, 'to').mockImplementation(() => {});
  open('/orders?x=1', null);
  await waitFor(() =>
    expect(to).toHaveBeenCalledWith('/signin?next=%2Ffood%2Forders%3Fx%3D1'),
  );
});

test('signing out (here or in another frontend) also leaves for sign-in', async () => {
  const to = vi.spyOn(leave, 'to').mockImplementation(() => {});
  gateway(['GET', '/food/shops', [200, []]]);
  const user = open('/shops');
  await user.click(await screen.findByRole('button', { name: 'Sign out' }));
  await waitFor(() =>
    expect(to).toHaveBeenCalledWith('/signin?next=%2Ffood%2Fshops'),
  );
});

test('a student orders: shop, menu, cart, pay, then follows the order live', async () => {
  const stream = eventStream();
  const calls = gateway(
    ['GET', '/food/shops', [200, [shop()]]],
    ['GET', `/food/shops/${SHOP_ID}`, [200, shop()]],
    [
      'POST',
      '/food/checkouts',
      [
        200,
        {
          checkoutId: 'c1',
          status: 'succeeded',
          total: 7000,
          failureReason: null,
          orderId: ORDER_ID,
        },
      ],
    ],
    ['GET', `/food/orders/${ORDER_ID}`, [200, order({ total: 7000 })]],
    ['GET', `/food/orders/${ORDER_ID}/events`, stream.respond],
  );
  const user = open('/');

  await user.click(await screen.findByRole('link', { name: /Main Cafeteria/ }));
  expect(await screen.findByText('Chicken shawarma')).toBeVisible();
  // The offer price is what a student pays; the regular one is crossed out.
  expect(screen.getByLabelText('Regular price')).toHaveTextContent('35.00');

  await user.click(
    screen.getByRole('button', { name: 'Add Chicken shawarma' }),
  );
  await user.click(
    screen.getByRole('button', { name: 'Add Chicken shawarma' }),
  );
  await user.click(screen.getByRole('button', { name: 'Add Tea' }));
  const cart = screen.getByRole('complementary', { name: 'Cart' });
  expect(
    within(cart).getByLabelText('Chicken shawarma quantity'),
  ).toHaveTextContent('2');
  expect(screen.getByLabelText('3 items')).toBeVisible();

  await user.click(within(cart).getByRole('link', { name: 'Go to checkout' }));
  await user.click(
    await screen.findByRole('button', { name: /^Pay EGP\s?70\.00$/ }),
  );

  const checkout = calls.find((c) => c.method === 'POST')!;
  expect(checkout.body).toEqual({
    shopId: SHOP_ID,
    items: [
      { itemId: SHAWARMA_ID, quantity: 2 },
      { itemId: TEA_ID, quantity: 1 },
    ],
    paymentMethod: 'fake_success',
  });
  expect(checkout.headers['Idempotency-Key']).toMatch(UUID);
  expect(checkout.headers.Authorization).toMatch(/^Bearer /);

  // The order page: pickup code, then live updates as the shop works.
  expect(await screen.findByText('K7QM')).toBeVisible();
  stream.status(ORDER_ID, 'placed');
  expect(await screen.findByText(/This page updates by itself/)).toBeVisible();
  stream.status(ORDER_ID, 'accepted');
  stream.push(': ping\n\n');
  stream.status(ORDER_ID, 'ready');
  expect(
    await screen.findByText('Show your pickup code at the counter.', {
      exact: false,
    }),
  ).toBeVisible();
  expect(screen.getAllByText('Ready to collect')[0]).toBeVisible();
  expect(screen.queryByLabelText('3 items')).not.toBeInTheDocument();

  const events = calls.find((c) => c.path.endsWith('/events'))!;
  expect(events.headers.Authorization).toMatch(/^Bearer /);
});

test('paying again after no answer reuses the key, so it is never charged twice', async () => {
  const calls = gateway(
    ['GET', `/food/shops/${SHOP_ID}`, [200, shop()]],
    [
      'POST',
      '/food/checkouts',
      [
        new Error('offline'),
        [
          200,
          {
            checkoutId: 'c1',
            status: 'succeeded',
            total: 3000,
            failureReason: null,
            orderId: ORDER_ID,
          },
        ],
      ],
    ],
    ['GET', `/food/orders/${ORDER_ID}`, [200, order({ status: 'collected' })]],
  );
  const user = open(`/shops/${SHOP_ID}`);
  await user.click(
    await screen.findByRole('button', { name: 'Add Chicken shawarma' }),
  );
  await user.click(screen.getByRole('link', { name: 'Go to checkout' }));
  await user.click(await screen.findByRole('button', { name: /^Pay/ }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    "won't charge you twice",
  );
  // The card can't be switched while the first payment's fate is unknown.
  expect(
    screen.getByRole('radio', { name: /payment is declined/ }),
  ).toBeDisabled();
  await user.click(
    screen.getByRole('button', { name: 'Try the payment again' }),
  );

  expect(await screen.findByText('Enjoy your meal.')).toBeVisible();
  const [first, second] = calls.filter((c) => c.method === 'POST');
  expect(second.headers['Idempotency-Key']).toBe(
    first.headers['Idempotency-Key'],
  );
});

test('a declined payment makes no order, and the next try is a new payment', async () => {
  const calls = gateway(
    ['GET', `/food/shops/${SHOP_ID}`, [200, shop()]],
    [
      'POST',
      '/food/checkouts',
      [
        200,
        {
          checkoutId: 'c1',
          status: 'failed',
          total: 3000,
          failureReason: 'Payment declined',
          orderId: null,
        },
      ],
    ],
  );
  const user = open(`/shops/${SHOP_ID}`);
  await user.click(
    await screen.findByRole('button', { name: 'Add Chicken shawarma' }),
  );
  await user.click(screen.getByRole('link', { name: 'Go to checkout' }));
  await user.click(
    await screen.findByRole('radio', { name: /payment is declined/ }),
  );
  await user.click(screen.getByRole('button', { name: /^Pay/ }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Payment declined. No order was made and you were not charged.',
  );
  await user.click(screen.getByRole('button', { name: /^Pay/ }));
  await waitFor(() =>
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2),
  );
  const [first, second] = calls.filter((c) => c.method === 'POST');
  expect(second.headers['Idempotency-Key']).not.toBe(
    first.headers['Idempotency-Key'],
  );
  // The cart is still there to try again.
  expect(screen.getByText('Chicken shawarma')).toBeVisible();
});

test('the shop refusing the cart shows why', async () => {
  gateway(
    ['GET', `/food/shops/${SHOP_ID}`, [200, shop()]],
    ['POST', '/food/checkouts', [409, { message: 'This shop is closed' }]],
  );
  const user = open(`/shops/${SHOP_ID}`);
  await user.click(await screen.findByRole('button', { name: 'Add Tea' }));
  await user.click(screen.getByRole('link', { name: 'Go to checkout' }));
  await user.click(await screen.findByRole('button', { name: /^Pay/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'This shop is closed',
  );
});

test('a cart holds one shop: adding from another asks first', async () => {
  const other = '650000000000000000000002';
  gateway(
    ['GET', `/food/shops/${SHOP_ID}`, [200, shop()]],
    [
      'GET',
      `/food/shops/${other}`,
      [200, shop({ id: other, name: 'Coffee Corner', menu: [shop().menu[1]] })],
    ],
    [
      'GET',
      '/food/shops',
      [200, [shop(), shop({ id: other, name: 'Coffee Corner' })]],
    ],
  );
  const user = open(`/shops/${SHOP_ID}`);
  await user.click(
    await screen.findByRole('button', { name: 'Add Chicken shawarma' }),
  );
  await user.click(screen.getByRole('link', { name: 'All shops' }));
  await user.click(await screen.findByRole('link', { name: /Coffee Corner/ }));
  await user.click(await screen.findByRole('button', { name: 'Add Tea' }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Your cart has items from Main Cafeteria',
  );
  await user.click(screen.getByRole('button', { name: 'Start a new cart' }));
  const cart = screen.getByRole('complementary', { name: 'Cart' });
  expect(within(cart).getByText('From Coffee Corner')).toBeVisible();
  expect(within(cart).queryByText('Chicken shawarma')).not.toBeInTheDocument();
});

test('a closed shop shows its menu but takes no orders', async () => {
  gateway(['GET', `/food/shops/${SHOP_ID}`, [200, shop({ isOpen: false })]]);
  open(`/shops/${SHOP_ID}`);
  expect(
    await screen.findByText(/This shop is closed right now/),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: 'Add Tea' })).toBeDisabled();
});

test('a rejected order shows the reason', async () => {
  const stream = eventStream();
  gateway(
    ['GET', `/food/orders/${ORDER_ID}`, [200, order({ status: 'accepted' })]],
    ['GET', `/food/orders/${ORDER_ID}/events`, stream.respond],
  );
  open(`/orders/${ORDER_ID}`);
  expect(await screen.findByText('K7QM')).toBeVisible();
  stream.status(ORDER_ID, 'rejected', 'Out of chicken');
  expect(await screen.findByText('Reason: Out of chicken')).toBeVisible();
  expect(screen.queryByText('K7QM')).not.toBeInTheDocument();
});

test('a dropped live stream reconnects and catches up', async () => {
  const first = eventStream();
  const second = eventStream();
  const calls = gateway(
    ['GET', `/food/orders/${ORDER_ID}`, [200, order()]],
    [
      'GET',
      `/food/orders/${ORDER_ID}/events`,
      (call, signal) => (dropped ? second : first).respond(call, signal),
    ],
  );
  let dropped = false;
  open(`/orders/${ORDER_ID}`);
  expect(await screen.findByText('K7QM')).toBeVisible();
  first.status(ORDER_ID, 'placed');
  await screen.findByText(/updates by itself/);
  dropped = true;
  first.end();
  expect(await screen.findByText(/Reconnecting/)).toBeVisible();

  // Each connection starts with the current status: it moved on meanwhile.
  second.status(ORDER_ID, 'preparing');
  expect(
    await screen.findByText(/Your food is being made/, {}, { timeout: 3000 }),
  ).toBeVisible();
  expect(calls.filter((c) => c.path.endsWith('/events'))).toHaveLength(2);
});

test('students see only their own pages', async () => {
  gateway(['GET', '/food/shops', [200, []]]);
  open('/manage');
  expect(
    await screen.findByRole('heading', { name: 'Order food' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('link', { name: 'Manage shops' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Your account' })).toHaveAttribute(
    'href',
    '/',
  );
});

test('an expired token ends the session', async () => {
  const to = vi.spyOn(leave, 'to').mockImplementation(() => {});
  gateway(['GET', '/food/shops', [401, { message: 'Unauthorized' }]]);
  open('/shops', login());
  await waitFor(() => expect(to).toHaveBeenCalled());
  expect(localStorage.getItem('campus-os.session')).toBeNull();
});

test('the sidebar keeps the same top items as the account pages, with food pages under Food', async () => {
  gateway(['GET', '/food/shops', [200, []]]);
  open('/shops');
  const nav = within(await screen.findByRole('navigation', { name: 'Main' }));

  expect(nav.getByRole('link', { name: 'Food' })).toHaveClass('active');
  const food = within(nav.getByRole('group', { name: 'Food' }));
  expect(
    food.getAllByRole('link').map((link) => link.textContent?.trim()),
  ).toEqual(['Order food', 'Cart', 'My orders']);
  expect(food.getByRole('link', { name: 'Order food' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(nav.queryByRole('link', { name: 'Accounts' })).not.toBeInTheDocument();
});

test('admins also get Accounts, and Manage shops under Food', async () => {
  gateway(['GET', '/food/shops', [200, []]]);
  open('/manage', login(['admin']));
  const nav = within(await screen.findByRole('navigation', { name: 'Main' }));
  const food = within(nav.getByRole('group', { name: 'Food' }));
  expect(
    food.getAllByRole('link').map((link) => link.textContent?.trim()),
  ).toEqual(['Manage shops']);
  expect(nav.getByRole('link', { name: 'Accounts' })).toHaveAttribute(
    'href',
    '/accounts',
  );
});

test.each<[string, Role[], string, boolean]>([
  ['student-only', ['student'], '/chat/', false],
  ['admin-only', ['admin'], '/chat/manage', true],
  ['combined-role', ['student', 'admin'], '/chat/', true],
])(
  'the Food sidebar links to Chat for a %s account',
  async (_label, roles, destination, manage) => {
    gateway(['GET', '/food/shops', [200, []]]);
    open('/', login(roles));
    const nav = within(await screen.findByRole('navigation', { name: 'Main' }));
    expect(nav.getByRole('link', { name: 'Help Hub' })).toHaveAttribute('href', '/help/');
    expect(nav.getByRole('link', { name: 'Chat' })).toHaveAttribute(
      'href',
      destination,
    );
    const group = nav.getByRole('group', { name: 'Chat' });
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
