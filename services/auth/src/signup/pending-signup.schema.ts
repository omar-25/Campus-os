import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type PendingSignupDocument = HydratedDocument<PendingSignup>;

@Schema({ collection: 'pending_signups' })
export class PendingSignup {
  @Prop({ required: true, unique: true })
  signupId: string;

  @Prop({ required: true, lowercase: true, trim: true, index: true })
  email: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true })
  password: string;

  @Prop({ required: true })
  codeHash: string;

  @Prop({ required: true })
  codeExpiresAt: Date;

  @Prop({ default: 0 })
  attempts: number;

  @Prop({ required: true })
  sentAt: Date;

  @Prop({ default: Date.now, expires: 60 * 60 * 24 })
  createdAt: Date;
}

export const PendingSignupSchema = SchemaFactory.createForClass(PendingSignup);
