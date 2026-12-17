import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type RoomDocument = HydratedDocument<Room>;

@Schema({ timestamps: true })
export class Room {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ trim: true, default: '', maxlength: 500 })
  description?: string;

  @Prop({ required: true })
  courseId: string;

  @Prop({
    required: true,
    enum: ['course', 'subgroup'],
    default: 'course',
  })
  type: string;

  @Prop({ type: String, default: null })
  parentRoomId: string | null;

  @Prop({ required: true })
  createdBy: string;
}

export const RoomSchema = SchemaFactory.createForClass(Room);

RoomSchema.index(
  { courseId: 1 },
  {
    unique: true,
    partialFilterExpression: { type: 'course' },
  },
);
