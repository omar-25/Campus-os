import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

import { Room, RoomSchema } from './schemas/room.schema.js';
import { Membership, MembershipSchema } from './schemas/membership.schema.js';

import { AuthModule } from '../auth/auth.module.js';
import { CoursesModule } from '../courses/courses.module.js';
import { Message, MessageSchema } from '../messages/schemas/message.schema.js';
import { RoomGrant, RoomGrantSchema } from './schemas/room-grant.schema.js';
import {
  SubgroupRequest,
  SubgroupRequestSchema,
} from './schemas/subgroup-request.schema.js';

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
      { name: Message.name, schema: MessageSchema },
      { name: RoomGrant.name, schema: RoomGrantSchema },
      { name: SubgroupRequest.name, schema: SubgroupRequestSchema },
    ]),
    AuthModule,
    CoursesModule,
  ],
  controllers: [RoomsController],
  providers: [RoomsService],
  exports: [RoomsService],
})
export class RoomsModule {}
