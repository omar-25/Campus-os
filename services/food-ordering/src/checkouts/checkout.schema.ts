import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { Piasters } from '../common/money.js';
import { OrderLine } from '../orders/order.schema.js';

export enum CheckoutStatus {
  PENDING = 'pending',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
}

/**
 * One attempt to pay for a cart. Kept apart from orders so that a failed
 * payment leaves no order behind.
 */
@Schema({ timestamps: true, collection: 'checkouts' })
export class Checkout {
  @Prop({ required: true })
  studentId: string;

  /** From the Idempotency-Key header: a repeated request gets this checkout back. */
  @Prop({ required: true })
  idempotencyKey: string;

  /** Hash of the cart, to refuse a reused key with a different cart. */
  @Prop({ required: true })
  fingerprint: string;

  @Prop({ required: true })
  shopId: string;

  @Prop({ required: true })
  shopName: string;

  @Prop({ type: [SchemaFactory.createForClass(OrderLine)], required: true })
  lines: OrderLine[];

  @Prop({ type: Number, required: true })
  total: Piasters;

  @Prop({ type: String, required: true, enum: CheckoutStatus })
  status: CheckoutStatus;

  @Prop({ type: String, default: null })
  paymentReference: string | null;

  @Prop({ type: String, default: null })
  failureReason: string | null;
}

export const CheckoutSchema = SchemaFactory.createForClass(Checkout);
CheckoutSchema.index({ studentId: 1, idempotencyKey: 1 }, { unique: true });
CheckoutSchema.index(
  { paymentReference: 1 },
  {
    unique: true,
    partialFilterExpression: { paymentReference: { $type: 'string' } },
  },
);

export interface CheckoutRecord {
  id: string;
  studentId: string;
  idempotencyKey: string;
  fingerprint: string;
  shopId: string;
  shopName: string;
  lines: OrderLine[];
  total: Piasters;
  status: CheckoutStatus;
  paymentReference: string | null;
  failureReason: string | null;
}
