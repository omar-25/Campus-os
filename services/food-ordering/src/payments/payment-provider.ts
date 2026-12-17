import type { Piasters } from '../common/money.js';

/** Injection token for the active PaymentProvider (chosen by PAYMENT_PROVIDER). */
export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export type PaymentOutcome = 'succeeded' | 'failed';

export interface StartPaymentInput {
  checkoutId: string;
  amount: Piasters;
  /** What the client sent as its payment method (a card token, for example). */
  method: string;
}

export interface StartedPayment {
  /** The provider's ID for this payment. Webhooks refer to it. */
  reference: string;
  /**
   * Set when the provider answers at once. `pending` means the result will
   * arrive later through the webhook.
   */
  outcome: PaymentOutcome | 'pending';
}

export interface PaymentWebhookEvent {
  reference: string;
  outcome: PaymentOutcome;
}

/** A port: the checkout code only knows this interface, never a provider. */
export interface PaymentProvider {
  start(input: StartPaymentInput): Promise<StartedPayment>;

  /**
   * Checks that a webhook really came from the provider and reads it.
   * Throws if the signature is wrong.
   */
  parseWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): PaymentWebhookEvent;
}

export class InvalidPaymentMethodError extends Error {}
export class InvalidWebhookError extends Error {}
