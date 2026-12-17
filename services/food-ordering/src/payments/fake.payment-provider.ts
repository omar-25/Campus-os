import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  InvalidPaymentMethodError,
  InvalidWebhookError,
} from './payment-provider.js';
import type {
  PaymentProvider,
  PaymentWebhookEvent,
  StartedPayment,
  StartPaymentInput,
} from './payment-provider.js';

export const FAKE_SIGNATURE_HEADER = 'x-fake-signature';

/**
 * Test "cards": the method decides the outcome. No money moves.
 * `fake_pending` leaves the result to a webhook, like a real redirect flow.
 */
export const FAKE_METHODS = {
  fake_success: 'succeeded',
  fake_declined: 'failed',
  fake_pending: 'pending',
} as const;

/**
 * A stand-in for a sandbox provider. It answers at once, and also accepts
 * webhooks signed with HMAC-SHA256 so the webhook path can be exercised the
 * same way a real provider would use it.
 */
export class FakePaymentProvider implements PaymentProvider {
  constructor(private readonly webhookSecret: string) {}

  start({ method }: StartPaymentInput): Promise<StartedPayment> {
    if (!Object.hasOwn(FAKE_METHODS, method)) {
      return Promise.reject(
        new InvalidPaymentMethodError(
          `Unknown payment method. Use one of: ${Object.keys(FAKE_METHODS).join(', ')}`,
        ),
      );
    }
    return Promise.resolve({
      reference: `fake_${randomUUID()}`,
      outcome: FAKE_METHODS[method as keyof typeof FAKE_METHODS],
    });
  }

  parseWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): PaymentWebhookEvent {
    const signature = headers[FAKE_SIGNATURE_HEADER];
    if (
      typeof signature !== 'string' ||
      !safeEqual(signature, this.sign(rawBody))
    ) {
      throw new InvalidWebhookError('Bad webhook signature');
    }

    let event: unknown;
    try {
      event = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new InvalidWebhookError('Webhook body is not JSON');
    }
    const { reference, outcome } = (event ?? {}) as Record<string, unknown>;
    if (
      typeof reference !== 'string' ||
      (outcome !== 'succeeded' && outcome !== 'failed')
    ) {
      throw new InvalidWebhookError('Webhook body is not a payment event');
    }
    return { reference, outcome };
  }

  /** Signs a webhook body. Exposed so tests and local scripts can send one. */
  sign(rawBody: Buffer | string): string {
    return createHmac('sha256', this.webhookSecret)
      .update(rawBody)
      .digest('hex');
  }
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
