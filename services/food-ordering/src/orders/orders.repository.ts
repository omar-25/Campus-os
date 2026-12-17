import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model } from 'mongoose';
import { withId } from '../common/lean.js';
import { Order } from './order.schema.js';
import type { OrderRecord, StatusChange } from './order.schema.js';
import type { OrderStatus } from './order-status.js';

export type NewOrder = Omit<OrderRecord, 'id' | 'createdAt' | 'updatedAt'>;

@Injectable()
export class OrdersRepository {
  constructor(@InjectModel(Order.name) private readonly orders: Model<Order>) {}

  /** Throws a duplicate-key error (code 11000) if the checkout already has an order. */
  async create(data: NewOrder, session?: ClientSession): Promise<OrderRecord> {
    const [created] = await this.orders.create([data], { session });
    return withId(created.toObject()) as OrderRecord;
  }

  async findById(id: string): Promise<OrderRecord | null> {
    const doc = await this.orders.findById(id).lean().exec();
    return doc && (withId(doc) as OrderRecord);
  }

  async findByCheckoutId(
    checkoutId: string,
    session?: ClientSession,
  ): Promise<OrderRecord | null> {
    const doc = await this.orders
      .findOne({ checkoutId }, null, { session })
      .lean()
      .exec();
    return doc && (withId(doc) as OrderRecord);
  }

  async findByStudent(studentId: string): Promise<OrderRecord[]> {
    const docs = await this.orders
      .find({ studentId })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean()
      .exec();
    return docs.map((doc) => withId(doc) as OrderRecord);
  }

  async findByShop(
    shopId: string,
    statuses?: OrderStatus[],
  ): Promise<OrderRecord[]> {
    const filter = statuses?.length
      ? { shopId, status: { $in: statuses } }
      : { shopId };
    const docs = await this.orders
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .lean()
      .exec();
    return docs.map((doc) => withId(doc) as OrderRecord);
  }

  /**
   * Compare-and-set: changes the status only if it is still `from`. Returns
   * null when someone else changed the order first.
   */
  async transition(
    id: string,
    from: OrderStatus,
    change: StatusChange,
    session?: ClientSession,
  ): Promise<OrderRecord | null> {
    const doc = await this.orders
      .findOneAndUpdate(
        { _id: id, status: from },
        { $set: { status: change.status }, $push: { history: change } },
        { returnDocument: 'after', session },
      )
      .lean()
      .exec();
    return doc && (withId(doc) as OrderRecord);
  }
}
