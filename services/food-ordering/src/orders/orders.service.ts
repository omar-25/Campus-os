import { randomInt } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import { Observable } from 'rxjs';
import type { ClientSession } from 'mongoose';
import { isAdmin } from '../auth/jwt.guard.js';
import type { AuthenticatedUser } from '../auth/jwt.guard.js';
import { CatalogService, canManageShop } from '../catalog/catalog.service.js';
import { Transactions } from '../common/transactions.js';
import { OutboxRepository } from '../outbox/outbox.repository.js';
import type { NewOutboxEvent } from '../outbox/outbox.repository.js';
import { OrderUpdates } from './order-updates.js';
import type { OrderLine, OrderRecord } from './order.schema.js';
import {
  canTransition,
  isFinal,
  isLaterThan,
  OrderStatus,
} from './order-status.js';
import { OrdersRepository } from './orders.repository.js';

/** Under the gateway's 10 s proxy timeout, which counts idle time on the socket. */
export const HEARTBEAT_MS = 5_000;

const PICKUP_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export interface PaidCheckout {
  id: string;
  studentId: string;
  shopId: string;
  shopName: string;
  lines: OrderLine[];
  total: number;
}

/** Event other services receive, e.g. `food.order.ready` for Notifications. */
export function orderEvent(order: OrderRecord): NewOutboxEvent {
  const last = order.history.at(-1);
  return {
    type: `food.order.${order.status}`,
    payload: {
      orderId: order.id,
      recipientId: order.studentId,
      shopId: order.shopId,
      shopName: order.shopName,
      status: order.status,
      pickupCode: order.pickupCode,
      total: order.total,
      reason: last?.reason ?? null,
    },
  };
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly orders: OrdersRepository,
    private readonly outbox: OutboxRepository,
    private readonly catalog: CatalogService,
    private readonly transactions: Transactions,
    private readonly updates: OrderUpdates,
  ) {}

  /**
   * Creates the order for a paid checkout. Run it inside the checkout's
   * transaction so the order and its `placed` event commit together.
   */
  async placeFromCheckout(
    checkout: PaidCheckout,
    session?: ClientSession,
  ): Promise<OrderRecord> {
    const order = await this.orders.create(
      {
        checkoutId: checkout.id,
        studentId: checkout.studentId,
        shopId: checkout.shopId,
        shopName: checkout.shopName,
        lines: checkout.lines,
        total: checkout.total,
        status: OrderStatus.PLACED,
        pickupCode: pickupCode(),
        history: [
          {
            status: OrderStatus.PLACED,
            at: new Date(),
            by: checkout.studentId,
            reason: null,
          },
        ],
      },
      session,
    );
    await this.outbox.add([orderEvent(order)], session);
    return order;
  }

  findByCheckoutId(checkoutId: string, session?: ClientSession) {
    return this.orders.findByCheckoutId(checkoutId, session);
  }

  /** Tells open SSE streams. Call only after the change has committed. */
  announce(order: OrderRecord) {
    this.updates.publish(order);
  }

  listMine(user: AuthenticatedUser) {
    return this.orders.findByStudent(user.sub);
  }

  async listForShop(
    shopId: string,
    user: AuthenticatedUser,
    statuses?: OrderStatus[],
  ) {
    await this.catalog.getManagedShop(shopId, user);
    return this.orders.findByShop(shopId, statuses);
  }

  /** The student who placed it, the shop's staff and admins may see an order. */
  async getForUser(orderId: string, user: AuthenticatedUser) {
    const order = await this.orders.findById(orderId);
    if (!order) throw new NotFoundException('Order not found');
    if (order.studentId === user.sub || isAdmin(user)) return order;

    const shop = await this.catalog.getShop(order.shopId).catch(() => null);
    if (shop && canManageShop(user, shop)) return order;
    throw new NotFoundException('Order not found');
  }

  async changeStatus(
    orderId: string,
    to: OrderStatus,
    reason: string | undefined,
    user: AuthenticatedUser,
  ): Promise<OrderRecord> {
    const order = await this.orders.findById(orderId);
    if (!order) throw new NotFoundException('Order not found');
    await this.catalog.getManagedShop(order.shopId, user);

    if (!canTransition(order.status, to)) {
      throw new ConflictException(
        `An order that is ${order.status} cannot become ${to}`,
      );
    }
    if (to === OrderStatus.REJECTED && !reason) {
      throw new BadRequestException('A reason is required to reject an order');
    }

    const updated = await this.transactions.run(async (session) => {
      const changed = await this.orders.transition(
        orderId,
        order.status,
        { status: to, at: new Date(), by: user.sub, reason: reason ?? null },
        session,
      );
      if (!changed) {
        throw new ConflictException(
          'The order was changed by someone else. Reload it and try again.',
        );
      }
      await this.outbox.add([orderEvent(changed)], session);
      return changed;
    });

    this.announce(updated);
    return updated;
  }

  /**
   * Server-Sent Events for one order: the current status at once, then each
   * change, and a comment line as a heartbeat. Ends after a final status.
   */
  async stream(
    orderId: string,
    user: AuthenticatedUser,
  ): Promise<Observable<MessageEvent>> {
    await this.getForUser(orderId, user);

    return new Observable<MessageEvent>((subscriber) => {
      let last: OrderStatus | undefined;
      const send = (order: OrderRecord) => {
        // The live update and the fresh read can arrive in either order.
        if (last && !isLaterThan(order.status, last)) return;
        last = order.status;
        subscriber.next({
          type: 'status',
          id: `${order.id}:${order.status}`,
          data: {
            orderId: order.id,
            status: order.status,
            at: order.history.at(-1)?.at ?? order.updatedAt,
            reason: order.history.at(-1)?.reason ?? null,
          },
        });
        if (isFinal(order.status)) subscriber.complete();
      };

      // Subscribe before reading, so no change can slip between the two.
      const live = this.updates.of(orderId).subscribe(send);
      const heartbeat = setInterval(
        () => subscriber.next({ comment: 'ping' }),
        HEARTBEAT_MS,
      );
      this.orders.findById(orderId).then(
        (order) => (order ? send(order) : subscriber.complete()),
        (error: unknown) => subscriber.error(error),
      );

      return () => {
        live.unsubscribe();
        clearInterval(heartbeat);
      };
    });
  }
}

function pickupCode(): string {
  return Array.from(
    { length: 4 },
    () => PICKUP_ALPHABET[randomInt(PICKUP_ALPHABET.length)],
  ).join('');
}
