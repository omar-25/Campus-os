import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';

@Schema({ timestamps: true })
export class SubgroupRequest {
  @Prop({ required: true, type: Types.ObjectId, ref: 'Room' })
  parentRoomId!: Types.ObjectId;

  @Prop({ required: true })
  courseId!: string;

  @Prop({ required: true })
  studentId!: string;

  @Prop({ required: true, trim: true, maxlength: 100 })
  name!: string;

  @Prop({ default: '', trim: true, maxlength: 500 })
  description!: string;

  @Prop({
    required: true,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
    type: String,
  })
  status!: 'pending' | 'approved' | 'rejected';

  @Prop()
  rejectionReason?: string;

  @Prop()
  reviewedBy?: string;

  @Prop({ type: Types.ObjectId, ref: 'Room' })
  subgroupId?: Types.ObjectId;
}

export type SubgroupRequestDocument = HydratedDocument<SubgroupRequest>;
export const SubgroupRequestSchema =
  SchemaFactory.createForClass(SubgroupRequest);
SubgroupRequestSchema.index({ studentId: 1, createdAt: -1 });
SubgroupRequestSchema.index({ status: 1, createdAt: 1 });
