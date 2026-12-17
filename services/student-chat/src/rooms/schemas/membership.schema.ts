import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';

export type MembershipDocument = HydratedDocument<Membership>;

@Schema()
export class Membership {
  @Prop({
    type: Types.ObjectId,
    ref: 'Room',
    required: true,
  })
  roomId: Types.ObjectId;

  @Prop({ required: true })
  studentId: string;

  @Prop({ default: Date.now })
  joinedAt: Date;

  @Prop({ default: false })
  muted?: boolean;

  @Prop()
  displayName?: string;

  @Prop()
  grantedBy?: string;

  @Prop()
  grantedAt?: Date;
}

export const MembershipSchema = SchemaFactory.createForClass(Membership);

MembershipSchema.index({ roomId: 1, studentId: 1 }, { unique: true });
