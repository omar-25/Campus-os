import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';

export type MessageDocument = HydratedDocument<Message>;

@Schema({ timestamps: true })
export class Message {
  @Prop({
    type: Types.ObjectId,
    ref: 'Room',
    required: true,
  })
  roomId: Types.ObjectId;

  @Prop({ required: true })
  senderId: string;

  @Prop()
  senderName?: string;

  @Prop({
    required: true,
    trim: true,
    maxlength: 2000,
  })
  content: string;
}

export const MessageSchema = SchemaFactory.createForClass(Message);

MessageSchema.index({
  roomId: 1,
  createdAt: -1,
});
