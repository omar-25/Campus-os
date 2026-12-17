import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import {
  MenuItemsRepository,
  ShopsRepository,
} from '../../src/catalog/catalog.repositories.js';
import { MenuItem, Shop } from '../../src/catalog/catalog.schemas.js';
import { Checkout } from '../../src/checkouts/checkout.schema.js';
import { CheckoutsRepository } from '../../src/checkouts/checkouts.repository.js';
import { Transactions } from '../../src/common/transactions.js';
import { configureApp } from '../../src/configure-app.js';
import { Order } from '../../src/orders/order.schema.js';
import { OrdersRepository } from '../../src/orders/orders.repository.js';
import { EVENT_PUBLISHER } from '../../src/outbox/event-publisher.js';
import type { IntegrationEvent } from '../../src/outbox/event-publisher.js';
import { OutboxRelay } from '../../src/outbox/outbox-relay.js';
import {
  OutboxEvent,
  OutboxRepository,
} from '../../src/outbox/outbox.repository.js';
import { FakePaymentProvider } from '../../src/payments/fake.payment-provider.js';
import {
  FakeCheckouts,
  FakeMenuItems,
  FakeOrders,
  FakeOutbox,
  FakeShops,
  fakeTransactions,
} from './fakes.js';

export const WEBHOOK_SECRET = 'test-webhook-secret';

export const users = {
  admin: { sub: 'admin-1', roles: ['admin'] },
  student: { sub: 'student-1', roles: ['student'] },
  otherStudent: { sub: 'student-2', roles: ['student'] },
  staff: { sub: 'staff-1', roles: ['restaurant_staff'] },
  otherStaff: { sub: 'staff-2', roles: ['restaurant_staff'] },
};
export type TestUser = keyof typeof users;

export async function createTestApp() {
  const db = {
    shops: new FakeShops(),
    items: new FakeMenuItems(),
    checkouts: new FakeCheckouts(),
    orders: new FakeOrders(),
    outbox: new FakeOutbox(),
  };
  const published: IntegrationEvent[] = [];
  const publisher = {
    fail: false,
    publish: vi.fn(async (event: IntegrationEvent) => {
      if (publisher.fail) throw new Error('broker down');
      published.push(event);
    }),
  };

  const fixture = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ConfigService)
    .useValue(
      new ConfigService({
        MONGODB_URI: 'mongodb://127.0.0.1:1/food_db',
        JWT_SECRET: randomBytes(32).toString('hex'),
        FRONTEND_URL: 'http://localhost:3000',
        PAYMENT_PROVIDER: 'fake',
        FAKE_PAYMENT_WEBHOOK_SECRET: WEBHOOK_SECRET,
        OUTBOX_POLL_MS: '0',
      }),
    )
    .overrideProvider(getConnectionToken())
    .useValue({ close: vi.fn() })
    .overrideProvider(getModelToken(Shop.name))
    .useValue({})
    .overrideProvider(getModelToken(MenuItem.name))
    .useValue({})
    .overrideProvider(getModelToken(Checkout.name))
    .useValue({})
    .overrideProvider(getModelToken(Order.name))
    .useValue({})
    .overrideProvider(getModelToken(OutboxEvent.name))
    .useValue({})
    .overrideProvider(ShopsRepository)
    .useValue(db.shops)
    .overrideProvider(MenuItemsRepository)
    .useValue(db.items)
    .overrideProvider(CheckoutsRepository)
    .useValue(db.checkouts)
    .overrideProvider(OrdersRepository)
    .useValue(db.orders)
    .overrideProvider(OutboxRepository)
    .useValue(db.outbox)
    .overrideProvider(Transactions)
    .useValue(fakeTransactions)
    .overrideProvider(EVENT_PUBLISHER)
    .useValue(publisher)
    .compile();

  const app: INestApplication<Server> = fixture.createNestApplication({
    logger: false,
    rawBody: true,
  });
  configureApp(app);
  await app.listen(0, '127.0.0.1');

  const jwt = app.get(JwtService, { strict: false });
  const token = (user: TestUser) => jwt.sign(users[user], { expiresIn: '1h' });
  const auth = (user: TestUser) => `Bearer ${token(user)}`;
  const api = () => request(app.getHttpServer());
  const address = app.getHttpServer().address();
  const baseUrl =
    typeof address === 'object' && address
      ? `http://127.0.0.1:${address.port}`
      : '';
  const provider = new FakePaymentProvider(WEBHOOK_SECRET);

  /** A shop run by `staff`, with a 35 EGP item on offer for 30 EGP and a 10 EGP item. */
  async function seedShop() {
    const shop = await db.shops.create({
      name: 'Main Cafeteria',
      location: 'Building B',
      isOpen: true,
      staffIds: [users.staff.sub],
    });
    const shawarma = await db.items.create({
      shopId: shop.id,
      name: 'Shawarma',
      description: '',
      price: 3500,
      available: true,
      offer: { price: 3000, endsAt: null },
    });
    const tea = await db.items.create({
      shopId: shop.id,
      name: 'Tea',
      description: '',
      price: 1000,
      available: true,
      offer: null,
    });
    return { shop, shawarma, tea };
  }

  /** Pays for a cart as `student`. */
  function checkout(
    body: {
      shopId: string;
      items: { itemId: string; quantity: number }[];
      paymentMethod?: string;
    },
    key: string = randomUUID(),
    user: TestUser = 'student',
  ) {
    return api()
      .post('/food/checkouts')
      .set('Authorization', auth(user))
      .set('Idempotency-Key', key)
      .send({ paymentMethod: 'fake_success', ...body });
  }

  function webhook(reference: string, outcome: 'succeeded' | 'failed') {
    const body = JSON.stringify({ reference, outcome });
    return api()
      .post('/food/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('x-fake-signature', provider.sign(body))
      .send(body);
  }

  return {
    app,
    db,
    published,
    publisher,
    relay: app.get(OutboxRelay),
    api,
    auth,
    token,
    baseUrl,
    seedShop,
    checkout,
    webhook,
  };
}

export type TestApp = Awaited<ReturnType<typeof createTestApp>>;
