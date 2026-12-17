import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule } from '@nestjs/config';
import { AuthAccountsService } from '../auth/auth-accounts.service.js';

import { MessagesController } from './messages.controller.js';
import { MessagesService } from './messages.service.js';
import { MessagesGateway } from './messages.gateway.js';

import { Message, MessageSchema } from './schemas/message.schema.js';

import { AuthModule } from '../auth/auth.module.js';
import { RoomsModule } from '../rooms/rooms.module.js';
import { ChatAdminController } from './chat-admin.controller.js';
import { AdminRoleGuard } from '../auth/admin-role.guard.js';

@Module({
  imports: [
    ConfigModule,
    MongooseModule.forFeature([
      {
        name: Message.name,
        schema: MessageSchema,
      },
    ]),
    AuthModule,
    RoomsModule,
  ],
  controllers: [MessagesController, ChatAdminController],
  providers: [
    MessagesService,
    MessagesGateway,
    AdminRoleGuard,
    AuthAccountsService,
  ],
  exports: [MessagesService],
})
export class MessagesModule {}
