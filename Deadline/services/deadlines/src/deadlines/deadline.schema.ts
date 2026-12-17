import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export const deadlineKinds = ['assignment', 'exam'] as const;
export type DeadlineKind = (typeof deadlineKinds)[number];

@Schema({ timestamps: true })
export class Deadline {
  @Prop({ required: true, immutable: true })
  ownerId!: string;

  @Prop({ required: true })
  title!: string;

  @Prop({ required: true })
  course!: string;

  @Prop({ type: String, enum: deadlineKinds, required: true })
  kind!: DeadlineKind;

  @Prop({ required: true })
  dueAt!: Date;

  @Prop({ type: Date, default: null })
  completedAt!: Date | null;

  @Prop({ type: Date, default: null })
  reminderRaisedAt!: Date | null;
}

export type DeadlineDocument = HydratedDocument<Deadline>;
export const DeadlineSchema = SchemaFactory.createForClass(Deadline);

DeadlineSchema.index({ ownerId: 1, dueAt: 1, _id: 1 });
DeadlineSchema.index({ completedAt: 1, reminderRaisedAt: 1, dueAt: 1 });
