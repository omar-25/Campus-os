import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema()
export class RoomGrant {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  roomId!: Types.ObjectId;

  @Prop({ required: true })
  accountId!: string;

  @Prop({ required: true })
  grantedBy!: string;

  @Prop({ required: true })
  grantedAt!: Date;
}

export const RoomGrantSchema = SchemaFactory.createForClass(RoomGrant);
