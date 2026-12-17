import { createTestApp, users } from './support/app.js';
import type { TestApp, TestUser } from './support/app.js';

describe('Orders, status and notifications (e2e)', () => {
  let t: TestApp;
  let orderId: string;
  let shopId: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(async () => {
    Object.values(t.db).forEach((table) => (table.rows = []));
    t.published.length = 0;
    t.publisher.fail = false;
    const { shop, tea } = await t.seedShop();
    shopId = shop.id;
    const { body } = await t
      .checkout({ shopId, items: [{ itemId: tea.id, quantity: 1 }] })
      .expect(201);
    orderId = body.orderId;
  });

  const move = (status: string, user: TestUser = 'staff', reason?: string) =>
    t
      .api()
      .patch(`/food/orders/${orderId}/status`)
      .set('Authorization', t.auth(user))
      .send({ status, reason });

  it('moves an order forward through every step', async () => {
    for (const status of ['accepted', 'preparing', 'ready', 'collected']) {
      const { body } = await move(status).expect(200);
      expect(body.status).toBe(status);
    }
    const order = t.db.orders.rows[0];
    expect(order.history.map((h) => h.status)).toEqual([
      'placed',
      'accepted',
      'preparing',
      'ready',
      'collected',
    ]);
    expect(order.history.at(-1)?.by).toBe(users.staff.sub);
  });

  it('never moves backwards or skips a step', async () => {
    await move('ready').expect(409);
    await move('placed').expect(409);
    await move('accepted').expect(200);
    await move('accepted').expect(409);
    await move('placed').expect(409);
    await move('collected').expect(409);
  });

  it('lets only staff of the shop (or admins) change the status', async () => {
    await move('accepted', 'student').expect(403);
    await move('rejected', 'student', 'changed my mind').expect(403);
    await move('accepted', 'otherStaff').expect(403);
    await move('accepted', 'admin').expect(200);
  });

  it('rejects an order the shop cannot fulfil, with a reason', async () => {
    await move('accepted').expect(200);
    await move('rejected').expect(400);
    const { body } = await move('rejected', 'staff', 'Out of bread').expect(
      200,
    );
    expect(body.status).toBe('rejected');
    expect(body.history.at(-1).reason).toBe('Out of bread');

    await move('preparing').expect(409);
    await move('ready').expect(409);
  });

  it('cannot reject an order that is ready', async () => {
    for (const status of ['accepted', 'preparing', 'ready']) {
      await move(status).expect(200);
    }
    await move('rejected', 'staff', 'too late').expect(409);
  });

  it('lets one of two simultaneous changes win', async () => {
    const results = await Promise.all([move('accepted'), move('accepted')]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(t.db.orders.rows[0].history).toHaveLength(2);
  });

  it('shows an order to its student and the shop only', async () => {
    const get = (user: TestUser) =>
      t.api().get(`/food/orders/${orderId}`).set('Authorization', t.auth(user));
    await get('student').expect(200);
    await get('staff').expect(200);
    await get('admin').expect(200);
    await get('otherStudent').expect(404);
    await get('otherStaff').expect(404);

    const mine = await t
      .api()
      .get('/food/orders/mine')
      .set('Authorization', t.auth('otherStudent'))
      .expect(200);
    expect(mine.body).toEqual([]);

    const incoming = await t
      .api()
      .get(`/food/shops/${shopId}/orders?status=placed,accepted`)
      .set('Authorization', t.auth('staff'))
      .expect(200);
    expect(incoming.body.map((o: { id: string }) => o.id)).toEqual([orderId]);
    await t
      .api()
      .get(`/food/shops/${shopId}/orders`)
      .set('Authorization', t.auth('otherStaff'))
      .expect(403);
    await t
      .api()
      .get(`/food/shops/${shopId}/orders?status=cooking`)
      .set('Authorization', t.auth('staff'))
      .expect(400);
  });

  describe('outbox', () => {
    it('sends food.order.ready to the student, through the relay', async () => {
      for (const status of ['accepted', 'preparing', 'ready']) {
        await move(status).expect(200);
      }
      expect(t.db.outbox.types()).toEqual([
        'food.order.placed',
        'food.order.accepted',
        'food.order.preparing',
        'food.order.ready',
      ]);

      await expect(t.relay.relayDue()).resolves.toBe(4);
      const ready = t.published.find((e) => e.type === 'food.order.ready');
      expect(ready).toMatchObject({
        id: expect.any(String),
        occurredAt: expect.any(String),
        payload: {
          orderId,
          recipientId: users.student.sub,
          shopId,
          shopName: 'Main Cafeteria',
          status: 'ready',
          pickupCode: expect.any(String),
        },
      });

      // Nothing is sent twice.
      await expect(t.relay.relayDue()).resolves.toBe(0);
    });

    it('keeps events and retries them when publishing fails', async () => {
      await move('rejected', 'staff', 'Closed early').expect(200);
      t.publisher.fail = true;

      await expect(t.relay.relayDue()).resolves.toBe(0);
      const failed = t.db.outbox.rows;
      expect(failed.every((e) => e.attempts === 1 && !e.sentAt)).toBe(true);
      expect(failed[0].nextAttemptAt.getTime()).toBeGreaterThan(Date.now());

      // Not due yet: the backoff holds them back.
      t.publisher.fail = false;
      await expect(t.relay.relayDue()).resolves.toBe(0);

      failed.forEach((e) => (e.nextAttemptAt = new Date(0)));
      await expect(t.relay.relayDue()).resolves.toBe(2);
      expect(t.published.map((e) => e.type)).toEqual([
        'food.order.placed',
        'food.order.rejected',
      ]);
      expect(t.published[1].payload).toMatchObject({ reason: 'Closed early' });
    });
  });

  describe('live tracking (SSE)', () => {
    async function openStream(user: TestUser) {
      return fetch(`${t.baseUrl}/food/orders/${orderId}/events`, {
        headers: { Authorization: `Bearer ${t.token(user)}` },
      });
    }

    async function readAll(response: Response): Promise<string[]> {
      const text = await response.text();
      return [...text.matchAll(/^data: (.*)$/gm)].map(
        (match) => JSON.parse(match[1]).status,
      );
    }

    it('streams each status change and ends after the last', async () => {
      const response = await openStream('student');
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain(
        'text/event-stream',
      );
      const statuses = readAll(response);

      await new Promise((resolve) => setTimeout(resolve, 50));
      for (const status of ['accepted', 'preparing', 'ready', 'collected']) {
        await move(status).expect(200);
      }

      await expect(statuses).resolves.toEqual([
        'placed',
        'accepted',
        'preparing',
        'ready',
        'collected',
      ]);
    });

    it('sends the final status at once and closes for a finished order', async () => {
      await move('rejected', 'staff', 'Sold out').expect(200);
      const response = await openStream('staff');
      await expect(readAll(response)).resolves.toEqual(['rejected']);
    });

    it('refuses other students before the stream starts', async () => {
      const response = await openStream('otherStudent');
      expect(response.status).toBe(404);
      await response.body?.cancel();

      const anonymous = await fetch(
        `${t.baseUrl}/food/orders/${orderId}/events`,
      );
      expect(anonymous.status).toBe(401);
      await anonymous.body?.cancel();
    });
  });
});
