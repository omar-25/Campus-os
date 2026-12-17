import { createTestApp, users } from './support/app.js';
import type { TestApp } from './support/app.js';

describe('Shops and menus (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());
  beforeEach(() => {
    t.db.shops.rows = [];
    t.db.items.rows = [];
  });

  it('requires a valid token', async () => {
    await t.api().get('/food/shops').expect(401);
    await t
      .api()
      .get('/food/shops')
      .set('Authorization', 'Bearer nope')
      .expect(401);
  });

  it('lets only admins create shops and assign staff', async () => {
    const body = { name: 'Juice Bar', location: 'Library' };
    await t
      .api()
      .post('/food/shops')
      .set('Authorization', t.auth('staff'))
      .send(body)
      .expect(403);

    const { body: shop } = await t
      .api()
      .post('/food/shops')
      .set('Authorization', t.auth('admin'))
      .send(body)
      .expect(201);
    expect(shop).toMatchObject({ ...body, isOpen: true, staffIds: [] });

    await t
      .api()
      .put(`/food/shops/${shop.id}/staff`)
      .set('Authorization', t.auth('admin'))
      .send({ staffIds: [users.staff.sub] })
      .expect(200);

    const { body: mine } = await t
      .api()
      .get('/food/shops/mine')
      .set('Authorization', t.auth('staff'))
      .expect(200);
    expect(mine.map((s: { id: string }) => s.id)).toEqual([shop.id]);
  });

  it('shows students the current price, the offer and only available items', async () => {
    const { shop, shawarma, tea } = await t.seedShop();
    await t.db.items.update(shop.id, tea.id, { available: false });

    const { body } = await t
      .api()
      .get(`/food/shops/${shop.id}`)
      .set('Authorization', t.auth('student'))
      .expect(200);
    expect(body.menu).toEqual([
      expect.objectContaining({
        id: shawarma.id,
        price: 3000,
        regularPrice: 3500,
        onOffer: true,
      }),
    ]);

    const { body: staffView } = await t
      .api()
      .get(`/food/shops/${shop.id}`)
      .set('Authorization', t.auth('staff'))
      .expect(200);
    expect(staffView.menu).toHaveLength(2);
  });

  it('ignores an offer that has ended', async () => {
    const { shop, shawarma } = await t.seedShop();
    await t.db.items.update(shop.id, shawarma.id, {
      offer: { price: 3000, endsAt: new Date(Date.now() - 1000) },
    });

    const { body } = await t
      .api()
      .get(`/food/shops/${shop.id}`)
      .set('Authorization', t.auth('student'))
      .expect(200);
    expect(body.menu[0]).toMatchObject({ price: 3500, onOffer: false });
  });

  it('lets staff manage only their own shop menu', async () => {
    const { shop, tea } = await t.seedShop();
    const item = { name: 'Falafel', price: 1500, offer: { price: 1200 } };

    await t
      .api()
      .post(`/food/shops/${shop.id}/menu`)
      .set('Authorization', t.auth('otherStaff'))
      .send(item)
      .expect(403);
    await t
      .api()
      .post(`/food/shops/${shop.id}/menu`)
      .set('Authorization', t.auth('student'))
      .send(item)
      .expect(403);

    const { body: created } = await t
      .api()
      .post(`/food/shops/${shop.id}/menu`)
      .set('Authorization', t.auth('staff'))
      .send(item)
      .expect(201);
    expect(created).toMatchObject({
      name: 'Falafel',
      price: 1500,
      offer: { price: 1200 },
    });

    await t
      .api()
      .patch(`/food/shops/${shop.id}/menu/${tea.id}`)
      .set('Authorization', t.auth('staff'))
      .send({ price: 1200, offer: { price: 900 } })
      .expect(200);
    await t
      .api()
      .patch(`/food/shops/${shop.id}/menu/${created.id}`)
      .set('Authorization', t.auth('staff'))
      .send({ offer: null })
      .expect(200);
    expect(t.db.items.rows.find((i) => i.id === created.id)?.offer).toBeNull();

    await t
      .api()
      .delete(`/food/shops/${shop.id}/menu/${tea.id}`)
      .set('Authorization', t.auth('staff'))
      .expect(204);
  });

  it('refuses an offer that is not below the price, and bad input', async () => {
    const { shop, tea } = await t.seedShop();
    const add = (body: object) =>
      t
        .api()
        .post(`/food/shops/${shop.id}/menu`)
        .set('Authorization', t.auth('staff'))
        .send(body);

    await add({ name: 'X', price: 1000, offer: { price: 1000 } }).expect(400);
    await add({ name: 'X', price: 10.5 }).expect(400);
    await add({ name: 'X', price: -1 }).expect(400);
    await add({ name: '', price: 100 }).expect(400);
    await add({ name: 'X', price: 100, shopId: 'other' }).expect(400);

    // Lowering the price under the running offer is refused too.
    await t.db.items.update(shop.id, tea.id, {
      offer: { price: 800, endsAt: null },
    });
    await t
      .api()
      .patch(`/food/shops/${shop.id}/menu/${tea.id}`)
      .set('Authorization', t.auth('staff'))
      .send({ price: 700 })
      .expect(400);

    await t
      .api()
      .get('/food/shops/not-an-id')
      .set('Authorization', t.auth('student'))
      .expect(400);
  });
});
