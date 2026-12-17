import { Injectable } from '@nestjs/common';
import { InjectModel, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema } from 'mongoose';
import type { ClientSession, Model } from 'mongoose';

@Schema({ collection: 'outbox' })
export class OutboxEvent {
  @Prop({ required: true })
  type: string;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  payload: Record<string, unknown>;

  @Prop({ required: true })
  occurredAt: Date;

  @Prop({ type: Date, default: null })
  sentAt: Date | null;

  @Prop({ default: 0 })
  attempts: number;

  @Prop({ required: true })
  nextAttemptAt: Date;

  /** Set while one relay works on the event, so two relays never both send it. */
  @Prop({ type: Date, default: null })
  lockedUntil: Date | null;

  @Prop({ type: String, default: null })
  lastError: string | null;
}

export const OutboxEventSchema = SchemaFactory.createForClass(OutboxEvent);
OutboxEventSchema.index({ sentAt: 1, nextAttemptAt: 1 });

export interface NewOutboxEvent {
  type: string;
  payload: Record<string, unknown>;
}

export interface PendingOutboxEvent {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  occurredAt: Date;
  attempts: number;
}

@Injectable()
export class OutboxRepository {
  constructor(
    @InjectModel(OutboxEvent.name) private readonly events: Model<OutboxEvent>,
  ) {}

  /** Call inside the transaction that makes the change the events describe. */
  async add(events: NewOutboxEvent[], session?: ClientSession): Promise<void> {
    const now = new Date();
    await this.events.insertMany(
      events.map((event) => ({
        ...event,
        occurredAt: now,
        nextAttemptAt: now,
      })),
      { session },
    );
  }

  /** Locks and returns the oldest event that is due, or null. */
  async claimNext(
    now: Date,
    lockMs: number,
  ): Promise<PendingOutboxEvent | null> {
    const doc = await this.events
      .findOneAndUpdate(
        {
          sentAt: null,
          nextAttemptAt: { $lte: now },
          $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }],
        },
        { $set: { lockedUntil: new Date(now.getTime() + lockMs) } },
        { sort: { occurredAt: 1, _id: 1 }, returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (!doc) return null;
    return {
      id: String(doc._id),
      type: doc.type,
      payload: doc.payload,
      occurredAt: doc.occurredAt,
      attempts: doc.attempts,
    };
  }

  async markSent(id: string, at: Date): Promise<void> {
    await this.events
      .updateOne({ _id: id }, { $set: { sentAt: at, lockedUntil: null } })
      .exec();
  }

  async markFailed(id: string, error: string, retryAt: Date): Promise<void> {
    await this.events
      .updateOne(
        { _id: id },
        {
          $inc: { attempts: 1 },
          $set: { lastError: error, nextAttemptAt: retryAt, lockedUntil: null },
        },
      )
      .exec();
  }
}
