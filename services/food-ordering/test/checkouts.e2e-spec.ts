import { randomUUID } from 'node:crypto';
import { createTestApp, users } from './support/app.js';
import type { TestApp } from './support/app.js';

describe('Checkout and payment (e2e)', () => {
  let t: TestApp;
  let seeded: Awaited<ReturnType<TestApp['seedShop']>>;
  let cart: { shopId: string; items: { itemId: string; quantity: number }[] };

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    Object.values(t.db).forEach((table) => (table.rows = []));
    seeded = await t.seedShop();
    cart = {
      shopId: seeded.shop.id,
      items: [
        { itemId: seeded.shawarma.id, quantity: 2 },
        { itemId: seeded.tea.id, quantity: 1 },
      ],
    };
  });

  it('places an order after a successful payment, priced on the server', async () => {
    const { body } = await t.checkout(cart).expect(201);

    expect(body).toMatchObject({ status: 'succeeded', total: 2 * 3000 + 1000 });
    expect(t.db.orders.rows).toHaveLength(1);
    const order = t.db.orders.rows[0];
    expect(body.orderId).toBe(order.id);
    expect(order).toMatchObject({
      studentId: users.student.sub,
      shopId: seeded.shop.id,
      status: 'placed',
      total: 7000,
      lines: [
        {
          itemId: seeded.shawarma.id,
          name: 'Shawarma',
          unitPrice: 3000,
          quantity: 2,
        },
        { itemId: seeded.tea.id, name: 'Tea', unitPrice: 1000, quantity: 1 },
      ],
    });
    expect(order.pickupCode).toMatch(/^[A-Z2-9]{4}$/);
    expect(t.db.outbox.types()).toEqual(['food.order.placed']);
  });

  it('creates no order when the payment fails', async () => {
    const { body } = await t
      .checkout({ ...cart, paymentMethod: 'fake_declined' })
      .expect(201);

    expect(body).toMatchObject({ status: 'failed', orderId: null });
    expect(t.db.orders.rows).toHaveLength(0);
    expect(t.db.outbox.rows).toHaveLength(0);
  });

  it('refuses an unknown payment method without creating an order', async () => {
    await t.checkout({ ...cart, paymentMethod: 'visa' }).expect(400);
    expect(t.db.checkouts.rows[0].status).toBe('failed');
    expect(t.db.orders.rows).toHaveLength(0);
  });

  it('returns the same checkout for a repeated Idempotency-Key', async () => {
    const key = randomUUID();
    const first = await t.checkout(cart, key).expect(201);
    const again = await t.checkout(cart, key).expect(201);

    expect(again.body).toEqual(first.body);
    expect(t.db.checkouts.rows).toHaveLength(1);
    expect(t.db.orders.rows).toHaveLength(1);

    await t.checkout({ ...cart, items: [cart.items[0]] }, key).expect(409);
  });

  it('creates one order when the same request arrives twice at once', async () => {
    const key = randomUUID();
    const results = await Promise.all([
      t.checkout(cart, key),
      t.checkout(cart, key),
    ]);

    expect(results.map((r) => r.status)).toEqual([201, 201]);
    // The loser gets the same checkout back, possibly while still pending.
    expect(results[0].body.checkoutId).toBe(results[1].body.checkoutId);
    expect(t.db.checkouts.rows).toHaveLength(1);
    expect(t.db.orders.rows).toHaveLength(1);
  });

  it('keys idempotency per student', async () => {
    const key = randomUUID();
    await t.checkout(cart, key, 'student').expect(201);
    await t.checkout(cart, key, 'otherStudent').expect(201);
    expect(t.db.orders.rows).toHaveLength(2);
  });

  it('requires a well-formed Idempotency-Key', async () => {
    await t
      .api()
      .post('/food/checkouts')
      .set('Authorization', t.auth('student'))
      .send({ ...cart, paymentMethod: 'fake_success' })
      .expect(400);
    await t.checkout(cart, 'short').expect(400);
  });

  it('only lets students check out', async () => {
    await t.checkout(cart, randomUUID(), 'staff').expect(403);
    await t.checkout(cart, randomUUID(), 'admin').expect(403);
  });

  it('refuses closed shops, unavailable items and bad carts', async () => {
    await t.checkout({ ...cart, items: [] }).expect(400);
    await t
      .checkout({ ...cart, items: [{ itemId: seeded.tea.id, quantity: 0 }] })
      .expect(400);
    await t
      .checkout({ ...cart, items: [{ itemId: seeded.tea.id, quantity: 21 }] })
      .expect(400);
    await t
      .checkout({ ...cart, items: [cart.items[1], cart.items[1]] })
      .expect(400);

    await t.db.items.update(seeded.shop.id, seeded.tea.id, {
      available: false,
    });
    await t.checkout(cart).expect(409);

    const otherShop = await t.db.shops.create({
      name: 'Other',
      location: 'X',
      isOpen: true,
      staffIds: [],
    });
    await t.checkout({ ...cart, shopId: otherShop.id }).expect(409);

    await t.db.shops.update(seeded.shop.id, { isOpen: false });
    await t.checkout({ ...cart, items: [cart.items[0]] }).expect(409);

    expect(t.db.orders.rows).toHaveLength(0);
  });

  describe('webhooks', () => {
    async function pendingCheckout() {
      const { body } = await t
        .checkout({ ...cart, paymentMethod: 'fake_pending' })
        .expect(201);
      expect(body).toMatchObject({ status: 'pending', orderId: null });
      return t.db.checkouts.rows.find((c) => c.id === body.checkoutId)!;
    }

    it('places the order when the provider confirms, only once', async () => {
      const checkout = await pendingCheckout();
      const reference = checkout.paymentReference!;

      const results = await Promise.all([
        t.webhook(reference, 'succeeded'),
        t.webhook(reference, 'succeeded'),
      ]);
      expect(results.map((r) => r.status)).toEqual([200, 200]);
      await t.webhook(reference, 'succeeded').expect(200);

      expect(t.db.orders.rows).toHaveLength(1);
      expect(t.db.outbox.types()).toEqual(['food.order.placed']);

      // A late failure report does not undo a confirmed payment.
      await t.webhook(reference, 'failed').expect(200);
      expect(t.db.checkouts.rows[0].status).toBe('succeeded');

      const { body } = await t
        .api()
        .get(`/food/checkouts/${checkout.id}`)
        .set('Authorization', t.auth('student'))
        .expect(200);
      expect(body).toMatchObject({
        status: 'succeeded',
        orderId: t.db.orders.rows[0].id,
      });
      await t
        .api()
        .get(`/food/checkouts/${checkout.id}`)
        .set('Authorization', t.auth('otherStudent'))
        .expect(404);
    });

    it('creates no order when the provider reports a failure', async () => {
      const checkout = await pendingCheckout();
      await t.webhook(checkout.paymentReference!, 'failed').expect(200);
      await t.webhook(checkout.paymentReference!, 'succeeded').expect(200);

      expect(t.db.checkouts.rows[0].status).toBe('failed');
      expect(t.db.orders.rows).toHaveLength(0);
    });

    it('rejects unsigned or unknown webhooks', async () => {
      const checkout = await pendingCheckout();
      await t
        .api()
        .post('/food/payments/webhook')
        .set('x-fake-signature', 'forged')
        .send({ reference: checkout.paymentReference, outcome: 'succeeded' })
        .expect(400);
      await t.webhook('fake_unknown', 'succeeded').expect(404);
      expect(t.db.orders.rows).toHaveLength(0);
    });
  });
});
