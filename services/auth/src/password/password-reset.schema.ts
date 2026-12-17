import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type PasswordResetDocument = HydratedDocument<PasswordReset>;

@Schema({ collection: 'password_resets' })
export class PasswordReset {
  @Prop({ required: true, unique: true })
  resetId: string;

  @Prop({ required: true, index: true })
  userId: string;

  @Prop({ required: true, lowercase: true, trim: true, index: true })
  email: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true })
  codeHash: string;

  @Prop({ required: true })
  codeExpiresAt: Date;

  @Prop({ default: 0 })
  attempts: number;

  @Prop({ required: true })
  sentAt: Date;

  @Prop({ index: { unique: true, sparse: true } })
  tokenHash?: string;

  @Prop()
  tokenExpiresAt?: Date;

  @Prop({ default: Date.now, expires: 60 * 60 * 24 })
  createdAt: Date;
}

export const PasswordResetSchema = SchemaFactory.createForClass(PasswordReset);
