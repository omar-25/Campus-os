import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

import { Room, RoomSchema } from './schemas/room.schema.js';
import {
  Membership,
  MembershipSchema,
} from './schemas/membership.schema.js';

import { AuthModule } from '../auth/auth.module.js';
import { CoursesModule } from '../courses/courses.module.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: Room.name,
        schema: RoomSchema,
      },
      {
        name: Membership.name,
        schema: MembershipSchema,
      },
    ]),
    AuthModule,
    CoursesModule,
  ],
  controllers: [RoomsController],
  providers: [RoomsService],
  exports: [RoomsService],
})
export class RoomsModule {}