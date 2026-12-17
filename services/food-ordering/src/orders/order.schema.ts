import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { Piasters } from '../common/money.js';
import { OrderStatus } from './order-status.js';

/** A copy of the menu item as it was paid for: later menu edits don't change it. */
@Schema({ _id: false })
export class OrderLine {
  @Prop({ required: true })
  itemId: string;

  @Prop({ required: true })
  name: string;

  @Prop({ type: Number, required: true })
  unitPrice: Piasters;

  @Prop({ required: true })
  quantity: number;
}

const OrderLineSchema = SchemaFactory.createForClass(OrderLine);

@Schema({ _id: false })
export class StatusChange {
  @Prop({ type: String, required: true, enum: OrderStatus })
  status: OrderStatus;

  @Prop({ required: true })
  at: Date;

  /** Auth user ID of whoever made the change. */
  @Prop({ required: true })
  by: string;

  @Prop({ type: String, default: null })
  reason: string | null;
}

const StatusChangeSchema = SchemaFactory.createForClass(StatusChange);

@Schema({ timestamps: true, collection: 'orders' })
export class Order {
  /** Unique: one paid checkout can never become two orders. */
  @Prop({ required: true, unique: true })
  checkoutId: string;

  @Prop({ required: true, index: true })
  studentId: string;

  @Prop({ required: true })
  shopId: string;

  @Prop({ required: true })
  shopName: string;

  @Prop({ type: [OrderLineSchema], required: true })
  lines: OrderLine[];

  @Prop({ type: Number, required: true })
  total: Piasters;

  @Prop({ type: String, required: true, enum: OrderStatus })
  status: OrderStatus;

  /** Short code the student shows at the counter. */
  @Prop({ required: true })
  pickupCode: string;

  @Prop({ type: [StatusChangeSchema], default: [] })
  history: StatusChange[];
}

export const OrderSchema = SchemaFactory.createForClass(Order);
OrderSchema.index({ shopId: 1, status: 1, createdAt: -1 });

export interface OrderRecord {
  id: string;
  checkoutId: string;
  studentId: string;
  shopId: string;
  shopName: string;
  lines: OrderLine[];
  total: Piasters;
  status: OrderStatus;
  pickupCode: string;
  history: StatusChange[];
  createdAt: Date;
  updatedAt: Date;
}
