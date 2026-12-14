import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { maxLength } from 'class-validator';
import { Schema as MongooseSchema } from 'mongoose';
import type { Types } from 'mongoose';
import { Post } from '../../posts/schemas/post.schema.js';

export const REPLY_BODY_MAX_LENGTH = 2000;

@Schema({ timestamps: true, versionKey: false })
export class Reply {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: Post.name, required: true })
  postId: Types.ObjectId;

  @Prop({ required: true })
  authorId: string;

  @Prop({
    required: true,
    trim: true,
    validate: (value: string) => maxLength(value, REPLY_BODY_MAX_LENGTH),
  })
  body: string;
}

export const ReplySchema = SchemaFactory.createForClass(Reply);
ReplySchema.index({ postId: 1, createdAt: 1, _id: 1 });
