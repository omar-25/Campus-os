import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model } from 'mongoose';
import { withId } from '../common/lean.js';
import { Checkout, CheckoutStatus } from './checkout.schema.js';
import type { CheckoutRecord } from './checkout.schema.js';

export type NewCheckout = Omit<
  CheckoutRecord,
  'id' | 'status' | 'paymentReference' | 'failureReason'
>;

@Injectable()
export class CheckoutsRepository {
  constructor(
    @InjectModel(Checkout.name) private readonly checkouts: Model<Checkout>,
  ) {}

  /** Throws a duplicate-key error (11000) if the student reused the key. */
  async create(data: NewCheckout): Promise<CheckoutRecord> {
    const created = await this.checkouts.create({
      ...data,
      status: CheckoutStatus.PENDING,
    });
    return withId(created.toObject()) as CheckoutRecord;
  }

  async findById(id: string): Promise<CheckoutRecord | null> {
    const doc = await this.checkouts.findById(id).lean().exec();
    return doc && (withId(doc) as CheckoutRecord);
  }

  async findByKey(
    studentId: string,
    idempotencyKey: string,
  ): Promise<CheckoutRecord | null> {
    const doc = await this.checkouts
      .findOne({ studentId, idempotencyKey })
      .lean()
      .exec();
    return doc && (withId(doc) as CheckoutRecord);
  }

  async findByReference(reference: string): Promise<CheckoutRecord | null> {
    const doc = await this.checkouts
      .findOne({ paymentReference: reference })
      .lean()
      .exec();
    return doc && (withId(doc) as CheckoutRecord);
  }

  async setReference(id: string, reference: string): Promise<void> {
    await this.checkouts
      .updateOne({ _id: id }, { $set: { paymentReference: reference } })
      .exec();
  }

  /** pending → succeeded. False if the checkout was not pending any more. */
  async markSucceeded(id: string, session?: ClientSession): Promise<boolean> {
    const result = await this.checkouts
      .updateOne(
        { _id: id, status: CheckoutStatus.PENDING },
        { $set: { status: CheckoutStatus.SUCCEEDED } },
        { session },
      )
      .exec();
    return result.modifiedCount === 1;
  }

  /** pending → failed. False if the checkout was not pending any more. */
  async markFailed(id: string, reason: string): Promise<boolean> {
    const result = await this.checkouts
      .updateOne(
        { _id: id, status: CheckoutStatus.PENDING },
        { $set: { status: CheckoutStatus.FAILED, failureReason: reason } },
      )
      .exec();
    return result.modifiedCount === 1;
  }
}
