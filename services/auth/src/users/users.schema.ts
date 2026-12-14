import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

export enum UserRole {
    STUDENT = 'student',
    ADMIN = 'admin',
    RESTAURANT_STAFF = 'restaurant_staff',
    ALUMNI = 'alumni',
    CLUB_MEMBER = 'club_member',
    LECTURER='lecturer',
  }

@Schema({ timestamps: true, collection: 'users' })
export class User {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true, select: false })
  password: string;

@Prop({
  type: [String],
  enum: Object.values(UserRole),
  default: [UserRole.STUDENT],
})
roles: UserRole[];
}

export const UserSchema = SchemaFactory.createForClass(User);