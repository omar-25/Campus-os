import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { maxLength } from 'class-validator';

export const POST_TITLE_MAX_LENGTH = 150;
export const POST_BODY_MAX_LENGTH = 2000;

export enum PostCategory {
  QUESTIONS = 'QUESTIONS',
  LOST_AND_FOUND = 'LOST_AND_FOUND',
}

@Schema({ timestamps: true, toJSON: { versionKey: false } })
export class Post {
  @Prop({ required: true })
  authorId: string;

  @Prop({
    required: true,
    trim: true,
    validate: (value: string) => maxLength(value, POST_TITLE_MAX_LENGTH),
  })
  title: string;

  @Prop({
    required: true,
    trim: true,
    validate: (value: string) => maxLength(value, POST_BODY_MAX_LENGTH),
  })
  body: string;

  @Prop({ type: String, required: true, enum: PostCategory })
  category: PostCategory;
}

export const PostSchema = SchemaFactory.createForClass(Post);
PostSchema.index({ createdAt: -1, _id: -1 });
