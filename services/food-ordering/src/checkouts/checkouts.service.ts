import { createHash } from 'node:crypto';
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/jwt.guard.js';
import { MenuItemsRepository } from '../catalog/catalog.repositories.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { currentPrice } from '../catalog/catalog.schemas.js';
import { sum } from '../common/money.js';
import { isDuplicateKeyError, Transactions } from '../common/transactions.js';
import type { OrderRecord } from '../orders/order.schema.js';
import { OrdersService } from '../orders/orders.service.js';
import {
  InvalidPaymentMethodError,
  PAYMENT_PROVIDER,
} from '../payments/payment-provider.js';
import type {
  PaymentOutcome,
  PaymentProvider,
} from '../payments/payment-provider.js';
import { CheckoutStatus } from './checkout.schema.js';
import type { CheckoutRecord } from './checkout.schema.js';
import { CheckoutsRepository } from './checkouts.repository.js';
import type { CreateCheckoutDto } from './dto/checkouts.dto.js';

export interface CheckoutView {
  checkoutId: string;
  status: CheckoutStatus;
  total: number;
  failureReason: string | null;
  orderId: string | null;
}

@Injectable()
export class CheckoutsService {
  private readonly logger = new Logger('Checkouts');

  constructor(
    private readonly checkouts: CheckoutsRepository,
    private readonly catalog: CatalogService,
    private readonly menuItems: MenuItemsRepository,
    private readonly orders: OrdersService,
    private readonly transactions: Transactions,
    @Inject(PAYMENT_PROVIDER) private readonly payments: PaymentProvider,
  ) {}

  /**
   * Prices the cart on the server, takes payment and, if it succeeds, places
   * the order. Sending the same Idempotency-Key again returns the same
   * checkout instead of charging twice.
   */
  async start(
    user: AuthenticatedUser,
    dto: CreateCheckoutDto,
    idempotencyKey: string,
  ): Promise<CheckoutView> {
    const fingerprint = cartFingerprint(dto);
    const earlier = await this.checkouts.findByKey(user.sub, idempotencyKey);
    if (earlier) return this.replay(earlier, fingerprint);

    const priced = await this.priceCart(dto);
    let checkout: CheckoutRecord;
    try {
      checkout = await this.checkouts.create({
        studentId: user.sub,
        idempotencyKey,
        fingerprint,
        ...priced,
      });
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      // The same request raced this one and won.
      const winner = await this.checkouts.findByKey(user.sub, idempotencyKey);
      if (!winner) throw error;
      return this.replay(winner, fingerprint);
    }

    let payment;
    try {
      payment = await this.payments.start({
        checkoutId: checkout.id,
        amount: checkout.total,
        method: dto.paymentMethod,
      });
    } catch (error) {
      if (error instanceof InvalidPaymentMethodError) {
        await this.checkouts.markFailed(checkout.id, error.message);
        throw new BadRequestException(error.message);
      }
      // The provider may or may not have charged: leave the checkout pending
      // so a webhook can still settle it.
      this.logger.error(
        `Payment for checkout ${checkout.id} failed to start: ${String(error)}`,
      );
      throw new BadGatewayException('The payment provider is unavailable');
    }

    await this.checkouts.setReference(checkout.id, payment.reference);
    if (payment.outcome !== 'pending') {
      await this.settle(checkout, payment.outcome);
    }
    return this.view(checkout.id);
  }

  /** Webhook entry point: the provider reports how a payment ended. */
  async settleByReference(reference: string, outcome: PaymentOutcome) {
    const checkout = await this.checkouts.findByReference(reference);
    if (!checkout) throw new NotFoundException('Unknown payment reference');
    await this.settle(checkout, outcome);
  }

  async getForStudent(checkoutId: string, user: AuthenticatedUser) {
    const checkout = await this.checkouts.findById(checkoutId);
    if (!checkout || checkout.studentId !== user.sub) {
      throw new NotFoundException('Checkout not found');
    }
    return this.view(checkoutId);
  }

  /**
   * Idempotent receiver: however often and in whatever order the outcome
   * arrives, a checkout yields at most one order. A failed payment never
   * creates one, and a success is never turned into a failure.
   */
  private async settle(checkout: CheckoutRecord, outcome: PaymentOutcome) {
    if (outcome === 'failed') {
      await this.checkouts.markFailed(checkout.id, 'Payment declined');
      return;
    }

    let placed: OrderRecord | null = null;
    try {
      placed = await this.transactions.run(async (session) => {
        if (!(await this.checkouts.markSucceeded(checkout.id, session))) {
          return null; // already settled earlier
        }
        return this.orders.placeFromCheckout(checkout, session);
      });
    } catch (error) {
      // The unique index on orders.checkoutId caught a duplicate.
      if (!isDuplicateKeyError(error)) throw error;
    }
    if (placed) this.orders.announce(placed);
  }

  private async replay(
    checkout: CheckoutRecord,
    fingerprint: string,
  ): Promise<CheckoutView> {
    if (checkout.fingerprint !== fingerprint) {
      throw new ConflictException(
        'This Idempotency-Key was already used for a different cart',
      );
    }
    return this.view(checkout.id);
  }

  private async view(checkoutId: string): Promise<CheckoutView> {
    const checkout = await this.checkouts.findById(checkoutId);
    if (!checkout) throw new NotFoundException('Checkout not found');
    const order =
      checkout.status === CheckoutStatus.SUCCEEDED
        ? await this.orders.findByCheckoutId(checkout.id)
        : null;
    return {
      checkoutId: checkout.id,
      status: checkout.status,
      total: checkout.total,
      failureReason: checkout.failureReason,
      orderId: order?.id ?? null,
    };
  }

  /** Prices come from the menu, never from the client. */
  private async priceCart(dto: CreateCheckoutDto) {
    const ids = dto.items.map((line) => line.itemId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Each item may appear only once');
    }

    const shop = await this.catalog.getShop(dto.shopId);
    if (!shop.isOpen) throw new ConflictException('This shop is closed');

    const items = new Map(
      (await this.menuItems.findManyInShop(shop.id, ids)).map((item) => [
        item.id,
        item,
      ]),
    );
    const now = new Date();
    const lines = dto.items.map(({ itemId, quantity }) => {
      const item = items.get(itemId);
      if (!item?.available) {
        throw new ConflictException(`Item ${itemId} is not available`);
      }
      return {
        itemId,
        name: item.name,
        unitPrice: currentPrice(item, now),
        quantity,
      };
    });

    return {
      shopId: shop.id,
      shopName: shop.name,
      lines,
      total: sum(lines.map((line) => line.unitPrice * line.quantity)),
    };
  }
}

function cartFingerprint(dto: CreateCheckoutDto): string {
  const items = [...dto.items]
    .sort((a, b) => a.itemId.localeCompare(b.itemId))
    .map((line) => [line.itemId, line.quantity]);
  return createHash('sha256')
    .update(JSON.stringify([dto.shopId, items, dto.paymentMethod]))
    .digest('hex');
}
