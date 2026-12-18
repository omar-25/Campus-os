import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export const complaintCategories = ['facilities', 'activities', 'courses'] as const;
export type ComplaintCategory = (typeof complaintCategories)[number];

export const complaintStatuses = ['open', 'in_progress', 'resolved'] as const;
export type ComplaintStatus = (typeof complaintStatuses)[number];

@Schema({ _id: false })
class ComplaintReply {
  @Prop({ required: true })
  id!: string;

  @Prop({ required: true })
  authorId!: string;

  @Prop({ required: true })
  message!: string;

  @Prop({ required: true })
  createdAt!: Date;
}

const ComplaintReplySchema = SchemaFactory.createForClass(ComplaintReply);

@Schema({ collection: 'complaints', timestamps: true })
export class Complaint {
  @Prop({ required: true, immutable: true })
  ownerId!: string;

  @Prop({ required: true })
  subject!: string;

  @Prop({ required: true })
  description!: string;

  @Prop({ type: String, enum: complaintCategories, required: true })
  category!: ComplaintCategory;

  @Prop({ type: String, default: null })
  courseCode!: string | null;

  @Prop({ required: true, default: false })
  anonymous!: boolean;

  @Prop({ type: String, enum: complaintStatuses, required: true, default: 'open' })
  status!: ComplaintStatus;

  @Prop({ type: [ComplaintReplySchema], default: [] })
  replies!: ComplaintReply[];

  createdAt!: Date;
  updatedAt!: Date;
}

export type ComplaintDocument = HydratedDocument<Complaint>;
export const ComplaintSchema = SchemaFactory.createForClass(Complaint);

ComplaintSchema.index({ ownerId: 1, createdAt: -1, _id: -1 });
ComplaintSchema.index({ createdAt: -1, _id: -1 });
