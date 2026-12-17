import { screen, waitFor, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import {
  gateway,
  login,
  open,
  order,
  ORDER_ID,
  shop,
  SHOP_ID,
  SHAWARMA_ID,
} from './support';

const staff = () => login(['restaurant_staff'], 'staff-1');
const admin = () => login(['admin'], 'admin-1');
const ACTIVE = '?status=placed,accepted,preparing,ready';

test('staff land on their own shops', async () => {
  const calls = gateway(['GET', '/food/shops/mine', [200, [shop()]]]);
  open('/', staff());
  expect(
    await screen.findByRole('link', { name: /Main Cafeteria/ }),
  ).toBeVisible();
  expect(calls[0].path).toBe('/food/shops/mine');
  expect(
    screen.queryByRole('heading', { name: 'New shop' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: 'Order food' }),
  ).not.toBeInTheDocument();
});

test('the board moves an order forward, oldest first', async () => {
  const older = order({
    id: 'o-old',
    pickupCode: 'AAAA',
    createdAt: '2026-12-17T09:00:00Z',
  });
  const newer = order({
    id: 'o-new',
    pickupCode: 'BBBB',
    createdAt: '2026-12-17T09:30:00Z',
  });
  const calls = gateway(
    ['GET', `/food/shops/${SHOP_ID}`, [200, shop()]],
    [
      'GET',
      `/food/shops/${SHOP_ID}/orders${ACTIVE}`,
      // The service lists newest first.
      [
        [200, [newer, older]],
        [200, [newer, { ...older, status: 'accepted' }]],
      ],
    ],
    [
      'PATCH',
      '/food/orders/o-old/status',
      [200, { ...older, status: 'accepted' }],
    ],
  );
  const user = open(`/manage/${SHOP_ID}`, staff());

  const fresh = await screen.findByRole('region', { name: 'New' });
  const cards = within(fresh).getAllByRole('article');
  expect(cards.map((c) => c.getAttribute('aria-label'))).toEqual([
    'Order AAAA',
    'Order BBBB',
  ]);

  await user.click(within(cards[0]).getByRole('button', { name: 'Accept' }));
  const accepted = screen.getByRole('region', { name: 'Accepted' });
  expect(
    await within(accepted).findByRole('article', { name: 'Order AAAA' }),
  ).toBeVisible();
  expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({
    status: 'accepted',
  });
});

test('rejecting needs a reason, which is sent to the student', async () => {
  const calls = gateway(
    ['GET', `/food/shops/${SHOP_ID}`, [200, shop()]],
    [
      'GET',
      `/food/shops/${SHOP_ID}/orders${ACTIVE}`,
      [
        [200, [order()]],
        [200, []],
      ],
    ],
    [
      'PATCH',
      `/food/orders/${ORDER_ID}/status`,
      [200, order({ status: 'rejected' })],
    ],
  );
  const user = open(`/manage/${SHOP_ID}`, staff());
  const card = await screen.findByRole('article', { name: 'Order K7QM' });

  await user.click(within(card).getByRole('button', { name: 'Reject' }));
  await user.click(within(card).getByRole('button', { name: 'Reject order' }));
  expect(calls.some((c) => c.method === 'PATCH')).toBe(false);

  await user.type(within(card).getByRole('textbox'), 'Out of chicken');
  await user.click(within(card).getByRole('button', { name: 'Reject order' }));
  await waitFor(() =>
    expect(
      screen.queryByRole('article', { name: 'Order K7QM' }),
    ).not.toBeInTheDocument(),
  );
  expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({
    status: 'rejected',
    reason: 'Out of chicken',
  });
});

test('when someone else changed the order first, the board says so and refreshes', async () => {
  gateway(
    ['GET', `/food/shops/${SHOP_ID}`, [200, shop()]],
    [
      'GET',
      `/food/shops/${SHOP_ID}/orders${ACTIVE}`,
      [
        [200, [order()]],
        [200, [order({ status: 'accepted' })]],
      ],
    ],
    [
      'PATCH',
      `/food/orders/${ORDER_ID}/status`,
      [
        409,
        {
          message:
            'The order was changed by someone else. Reload it and try again.',
        },
      ],
    ],
  );
  const user = open(`/manage/${SHOP_ID}`, staff());
  const card = await screen.findByRole('article', { name: 'Order K7QM' });
  await user.click(within(card).getByRole('button', { name: 'Accept' }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Order K7QM: The order was changed by someone else',
  );
  const accepted = screen.getByRole('region', { name: 'Accepted' });
  expect(
    await within(accepted).findByRole('article', { name: 'Order K7QM' }),
  ).toBeVisible();
});

test('the board checks for new orders by itself', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    gateway(
      ['GET', `/food/shops/${SHOP_ID}`, [200, shop()]],
      [
        'GET',
        `/food/shops/${SHOP_ID}/orders${ACTIVE}`,
        () => Response.json(placed ? [order()] : []),
      ],
    );
    let placed = false;
    open(`/manage/${SHOP_ID}`, staff());
    await screen.findByRole('region', { name: 'New' });
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    placed = true; // a student pays meanwhile
    await vi.advanceTimersByTimeAsync(5_000);
    expect(
      await screen.findByRole('article', { name: 'Order K7QM' }),
    ).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});

test('staff add a menu item with an offer, priced in pounds', async () => {
  const calls = gateway(
    ['GET', `/food/shops/${SHOP_ID}`, [200, shop()]],
    ['POST', `/food/shops/${SHOP_ID}/menu`, [201, {}]],
  );
  const user = open(`/manage/${SHOP_ID}/menu`, staff());
  const form = within(
    (await screen.findByRole('heading', { name: 'Add an item' })).closest(
      'section',
    )!,
  );

  await user.type(form.getByLabelText('Name'), 'Falafel wrap');
  await user.type(form.getByLabelText('Price (EGP)'), '25.5');
  await user.type(form.getByLabelText('Offer price (EGP)'), '30');
  await user.click(form.getByRole('button', { name: 'Add to menu' }));
  expect(
    form.getByText('The offer must cost less than the regular price'),
  ).toBeVisible();
  expect(calls.some((c) => c.method === 'POST')).toBe(false);

  await user.clear(form.getByLabelText('Offer price (EGP)'));
  await user.type(form.getByLabelText('Offer price (EGP)'), '20');
  await user.click(form.getByRole('button', { name: 'Add to menu' }));
  await waitFor(() =>
    expect(calls.some((c) => c.method === 'POST')).toBe(true),
  );
  expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
    name: 'Falafel wrap',
    description: '',
    price: 2550,
    available: true,
    offer: { price: 2000, endsAt: null },
  });
});

test('staff hide an item and edit its price', async () => {
  const calls = gateway(
    ['GET', `/food/shops/${SHOP_ID}`, [200, shop()]],
    ['PATCH', `/food/shops/${SHOP_ID}/menu/${SHAWARMA_ID}`, [200, {}]],
  );
  const user = open(`/manage/${SHOP_ID}/menu`, staff());
  const item = (await screen.findByText('Chicken shawarma')).closest('li')!;

  await user.click(within(item).getByRole('button', { name: 'Hide' }));
  await waitFor(() =>
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(1),
  );
  expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({
    available: false,
  });

  await user.click(within(item).getByRole('button', { name: 'Edit' }));
  const editor = within(
    screen.getByRole('button', { name: 'Save' }).closest('li')!,
  );
  // The form starts from the regular price and the running offer.
  expect(editor.getByLabelText('Price (EGP)')).toHaveValue('35');
  expect(editor.getByLabelText('Offer price (EGP)')).toHaveValue('30');
  await user.clear(editor.getByLabelText('Offer price (EGP)'));
  await user.click(editor.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(2),
  );
  expect(calls.filter((c) => c.method === 'PATCH')[1].body).toMatchObject({
    price: 3500,
    offer: null,
  });
});

test('staff close the shop', async () => {
  const calls = gateway(
    [
      'GET',
      `/food/shops/${SHOP_ID}`,
      [
        [200, shop()],
        [200, shop({ isOpen: false })],
      ],
    ],
    ['PATCH', `/food/shops/${SHOP_ID}`, [200, {}]],
  );
  const user = open(`/manage/${SHOP_ID}/settings`, staff());
  await user.click(
    await screen.findByRole('button', { name: 'Close the shop' }),
  );
  expect(
    await screen.findByRole('button', { name: 'Open the shop' }),
  ).toBeVisible();
  expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({
    isOpen: false,
  });
  // Only admins choose who runs a shop.
  expect(
    screen.queryByRole('heading', { name: 'Staff' }),
  ).not.toBeInTheDocument();
});

test('an admin creates a shop and adds staff by email', async () => {
  const created = {
    id: SHOP_ID,
    name: 'Juice Bar',
    location: 'Library',
    isOpen: true,
    staffIds: [],
  };
  const calls = gateway(
    ['GET', '/food/shops', [200, []]],
    ['POST', '/food/shops', [201, created]],
    [
      'GET',
      `/food/shops/${SHOP_ID}`,
      () =>
        Response.json({ ...created, staffIds: saved ? ['u-9'] : [], menu: [] }),
    ],
    [
      'GET',
      '/auth/users?email=omar%40uni.edu',
      [
        200,
        { id: 'u-9', name: 'Omar', email: 'omar@uni.edu', roles: ['student'] },
      ],
    ],
    [
      'GET',
      '/auth/users/lookup?ids=u-9',
      [
        200,
        [
          {
            id: 'u-9',
            name: 'Omar',
            email: 'omar@uni.edu',
            roles: ['student'],
          },
        ],
      ],
    ],
    [
      'PUT',
      `/food/shops/${SHOP_ID}/staff`,
      () => {
        saved = true;
        return Response.json({});
      },
    ],
  );
  let saved = false;
  const user = open('/', admin());

  await user.type(await screen.findByLabelText('Name'), 'Juice Bar');
  await user.type(screen.getByLabelText('Location'), 'Library');
  await user.click(screen.getByRole('button', { name: 'Create shop' }));
  expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
    name: 'Juice Bar',
    location: 'Library',
  });

  await user.type(await screen.findByLabelText('Add by email'), 'omar@uni.edu');
  await user.click(screen.getByRole('button', { name: 'Add' }));
  expect(
    await screen.findByText(/needs the Restaurant staff role/),
  ).toBeVisible();
  expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({
    staffIds: ['u-9'],
  });
  expect(screen.getByText('omar@uni.edu')).toBeVisible();
});

test('admins see who runs a shop, by name, and who still needs the staff role', async () => {
  const calls = gateway(
    [
      'GET',
      `/food/shops/${SHOP_ID}`,
      [200, shop({ staffIds: ['staff-1', 'new-hire', 'gone'] })],
    ],
    [
      'GET',
      '/auth/users/lookup?ids=staff-1,new-hire,gone',
      [
        200,
        [
          {
            id: 'staff-1',
            name: 'Karim Staff',
            email: 'karim@uni.edu',
            roles: ['restaurant_staff'],
          },
          {
            id: 'new-hire',
            name: 'Mona Adel',
            email: 'mona@uni.edu',
            roles: ['student'],
          },
        ],
      ],
    ],
  );
  open(`/manage/${SHOP_ID}/settings`, admin());

  const list = within(await screen.findByRole('list'));
  expect(await list.findByText('Karim Staff')).toBeVisible();
  expect(list.getByText('karim@uni.edu')).toBeVisible();
  const mona = list.getByText('Mona Adel').closest('li')!;
  expect(
    within(mona).getByText('Needs the Restaurant staff role'),
  ).toBeVisible();
  expect(list.getAllByText('Needs the Restaurant staff role')).toHaveLength(1);
  expect(list.getByText('No account any more (gone)')).toBeVisible();
  // One lookup for everyone, not a request per person.
  expect(
    new Set(
      calls.filter((c) => c.path.startsWith('/auth/')).map((c) => c.path),
    ),
  ).toEqual(new Set(['/auth/users/lookup?ids=staff-1,new-hire,gone']));
});

test('the staff list still works when names cannot be loaded', async () => {
  gateway(
    ['GET', `/food/shops/${SHOP_ID}`, [200, shop()]],
    ['GET', '/auth/users/lookup?ids=staff-1', [503, {}]],
  );
  open(`/manage/${SHOP_ID}/settings`, admin());
  expect(await screen.findByText(/Couldn't load staff names/)).toBeVisible();
  expect(screen.getByText('User staff-1')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Remove' })).toBeEnabled();
});
