import { Types } from 'mongoose';
import type {
  MenuItemRecord,
  ShopRecord,
} from '../../src/catalog/catalog.schemas.js';
import type {
  MenuItemChanges,
  NewMenuItem,
  NewShop,
  ShopChanges,
} from '../../src/catalog/catalog.repositories.js';
import { CheckoutStatus } from '../../src/checkouts/checkout.schema.js';
import type { CheckoutRecord } from '../../src/checkouts/checkout.schema.js';
import type { NewCheckout } from '../../src/checkouts/checkouts.repository.js';
import type {
  OrderRecord,
  StatusChange,
} from '../../src/orders/order.schema.js';
import type { OrderStatus } from '../../src/orders/order-status.js';
import type { NewOrder } from '../../src/orders/orders.repository.js';
import type {
  NewOutboxEvent,
  PendingOutboxEvent,
} from '../../src/outbox/outbox.repository.js';

// In-memory stand-ins for the repositories. They copy records in and out,
// as a database would, and enforce the same unique indexes.

const newId = () => new Types.ObjectId().toHexString();
const copy = <T>(value: T): T => structuredClone(value);

function duplicateKey(): Error {
  return Object.assign(new Error('E11000 duplicate key error'), {
    code: 11000,
  });
}

export class FakeShops {
  rows: ShopRecord[] = [];

  create(data: NewShop) {
    const row = { ...copy(data), id: newId() };
    this.rows.push(row);
    return Promise.resolve(copy(row));
  }
  findAll() {
    return Promise.resolve(copy(this.rows));
  }
  findByStaff(userId: string) {
    return Promise.resolve(
      copy(this.rows.filter((s) => s.staffIds.includes(userId))),
    );
  }
  findById(id: string) {
    return Promise.resolve(copy(this.rows.find((s) => s.id === id) ?? null));
  }
  update(id: string, changes: ShopChanges) {
    const row = this.rows.find((s) => s.id === id);
    if (row) Object.assign(row, copy(changes));
    return Promise.resolve(copy(row ?? null));
  }
}

export class FakeMenuItems {
  rows: MenuItemRecord[] = [];

  create(data: NewMenuItem) {
    const row = { ...copy(data), id: newId() };
    this.rows.push(row);
    return Promise.resolve(copy(row));
  }
  findByShop(shopId: string) {
    return Promise.resolve(copy(this.rows.filter((i) => i.shopId === shopId)));
  }
  findManyInShop(shopId: string, ids: string[]) {
    return Promise.resolve(
      copy(this.rows.filter((i) => i.shopId === shopId && ids.includes(i.id))),
    );
  }
  findInShop(shopId: string, id: string) {
    return Promise.resolve(
      copy(this.rows.find((i) => i.shopId === shopId && i.id === id) ?? null),
    );
  }
  update(shopId: string, id: string, changes: MenuItemChanges) {
    const row = this.rows.find((i) => i.shopId === shopId && i.id === id);
    if (row) Object.assign(row, copy(changes));
    return Promise.resolve(copy(row ?? null));
  }
  delete(shopId: string, id: string) {
    const before = this.rows.length;
    this.rows = this.rows.filter((i) => !(i.shopId === shopId && i.id === id));
    return Promise.resolve(this.rows.length < before);
  }
}

export class FakeCheckouts {
  rows: CheckoutRecord[] = [];

  async create(data: NewCheckout) {
    await tick();
    if (
      this.rows.some(
        (c) =>
          c.studentId === data.studentId &&
          c.idempotencyKey === data.idempotencyKey,
      )
    ) {
      throw duplicateKey();
    }
    const row: CheckoutRecord = {
      ...copy(data),
      id: newId(),
      status: CheckoutStatus.PENDING,
      paymentReference: null,
      failureReason: null,
    };
    this.rows.push(row);
    return copy(row);
  }
  findById(id: string) {
    return Promise.resolve(copy(this.rows.find((c) => c.id === id) ?? null));
  }
  findByKey(studentId: string, key: string) {
    return Promise.resolve(
      copy(
        this.rows.find(
          (c) => c.studentId === studentId && c.idempotencyKey === key,
        ) ?? null,
      ),
    );
  }
  findByReference(reference: string) {
    return Promise.resolve(
      copy(this.rows.find((c) => c.paymentReference === reference) ?? null),
    );
  }
  setReference(id: string, reference: string) {
    this.rows.find((c) => c.id === id)!.paymentReference = reference;
    return Promise.resolve();
  }
  async markSucceeded(id: string) {
    await tick();
    const row = this.rows.find(
      (c) => c.id === id && c.status === CheckoutStatus.PENDING,
    );
    if (row) row.status = CheckoutStatus.SUCCEEDED;
    return !!row;
  }
  markFailed(id: string, reason: string) {
    const row = this.rows.find(
      (c) => c.id === id && c.status === CheckoutStatus.PENDING,
    );
    if (row)
      Object.assign(row, {
        status: CheckoutStatus.FAILED,
        failureReason: reason,
      });
    return Promise.resolve(!!row);
  }
}

export class FakeOrders {
  rows: OrderRecord[] = [];

  async create(data: NewOrder) {
    await tick();
    if (this.rows.some((o) => o.checkoutId === data.checkoutId))
      throw duplicateKey();
    const now = new Date();
    const row: OrderRecord = {
      ...copy(data),
      id: newId(),
      createdAt: now,
      updatedAt: now,
    };
    this.rows.push(row);
    return copy(row);
  }
  findById(id: string) {
    return Promise.resolve(copy(this.rows.find((o) => o.id === id) ?? null));
  }
  findByCheckoutId(checkoutId: string) {
    return Promise.resolve(
      copy(this.rows.find((o) => o.checkoutId === checkoutId) ?? null),
    );
  }
  findByStudent(studentId: string) {
    return Promise.resolve(
      copy(this.rows.filter((o) => o.studentId === studentId)),
    );
  }
  findByShop(shopId: string, statuses?: OrderStatus[]) {
    return Promise.resolve(
      copy(
        this.rows.filter(
          (o) =>
            o.shopId === shopId &&
            (!statuses?.length || statuses.includes(o.status)),
        ),
      ),
    );
  }
  async transition(id: string, from: OrderStatus, change: StatusChange) {
    await tick();
    const row = this.rows.find((o) => o.id === id && o.status === from);
    if (!row) return null;
    row.status = change.status;
    row.history.push(copy(change));
    row.updatedAt = new Date();
    return copy(row);
  }
}

interface OutboxRow extends PendingOutboxEvent {
  sentAt: Date | null;
  nextAttemptAt: Date;
  lockedUntil: Date | null;
  lastError: string | null;
}

export class FakeOutbox {
  rows: OutboxRow[] = [];

  add(events: NewOutboxEvent[]) {
    const now = new Date();
    for (const event of events) {
      this.rows.push({
        ...copy(event),
        id: newId(),
        occurredAt: now,
        attempts: 0,
        sentAt: null,
        nextAttemptAt: now,
        lockedUntil: null,
        lastError: null,
      });
    }
    return Promise.resolve();
  }
  claimNext(now: Date, lockMs: number) {
    const row = this.rows.find(
      (e) =>
        !e.sentAt &&
        e.nextAttemptAt <= now &&
        (!e.lockedUntil || e.lockedUntil <= now),
    );
    if (!row) return Promise.resolve(null);
    row.lockedUntil = new Date(now.getTime() + lockMs);
    const { id, type, payload, occurredAt, attempts } = row;
    return Promise.resolve(copy({ id, type, payload, occurredAt, attempts }));
  }
  markSent(id: string, at: Date) {
    Object.assign(
      this.rows.find((e) => e.id === id)!,
      { sentAt: at, lockedUntil: null },
    );
    return Promise.resolve();
  }
  markFailed(id: string, error: string, retryAt: Date) {
    const row = this.rows.find((e) => e.id === id)!;
    Object.assign(row, {
      attempts: row.attempts + 1,
      lastError: error,
      nextAttemptAt: retryAt,
      lockedUntil: null,
    });
    return Promise.resolve();
  }
  types() {
    return this.rows.map((e) => e.type);
  }
}

/** No real transaction: runs the work directly. */
export const fakeTransactions = {
  run: <T>(work: (session?: undefined) => Promise<T>) => work(undefined),
};

/** Lets concurrent requests interleave, as they would against a database. */
function tick() {
  return new Promise<void>((resolve) => setImmediate(resolve));
}
