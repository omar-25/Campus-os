import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isObjectIdOrHexString, Model } from 'mongoose';

import { Message } from './schemas/message.schema.js';
import type { MessageDocument } from './schemas/message.schema.js';

import { RoomsService } from '../rooms/rooms.service.js';
import { SendMessageDto } from './dto/send-message.dto.js';
import { AuthAccountsService } from '../auth/auth-accounts.service.js';

@Injectable()
export class MessagesService {
  constructor(
    @InjectModel(Message.name)
    private readonly messageModel: Model<MessageDocument>,

    private readonly roomsService: RoomsService,
    private readonly accounts: AuthAccountsService,
  ) {}

  // Send and store a message
  async sendMessage(
    studentId: string,
    dto: SendMessageDto,
    roles: string[] = ['student'],
    authorization?: string,
  ) {
    // Resolve a verified author name before the retryable write callback.
    const adminName =
      roles.includes('admin') && authorization
        ? await this.accounts
            .byId(authorization, studentId)
            .then(({ name }) => name)
            .catch(() => undefined)
        : undefined;
    return this.roomsService.withRoomWrite(
      dto.roomId,
      async (room, session) => {
        const { muted, displayName } = await this.roomsService.memberState(
          room,
          studentId,
          session,
          roles,
        );
        if (muted) throw new ForbiddenException('You are muted in this room');
        const name = adminName ?? displayName;
        const [message] = await this.messageModel.create(
          [
            {
              roomId: room._id,
              senderId: studentId,
              ...(name ? { senderName: name } : {}),
              content: dto.content,
            },
          ],
          { session },
        );
        return message;
      },
    );
  }

  // Retrieve message history
  async getMessages(
    studentId: string,
    roomId: string,
    roles: string[] = ['student'],
  ) {
    const room = await this.roomsService.validateRoomAccess(
      studentId,
      roomId,
      undefined,
      roles,
    );
    return this.roomHistory(room._id);
  }

  async getAdminMessages(roomId: string) {
    const room = await this.roomsService.getRoom(roomId);
    return this.roomHistory(room._id);
  }

  private async roomHistory(roomId: MessageDocument['_id']) {
    const messages = await this.messageModel
      .find({ roomId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(50)
      .exec();

    return messages.reverse();
  }

  async deleteMessage(
    { sub, roles }: { sub: string; roles: string[] },
    messageId: string,
  ) {
    if (typeof sub !== 'string' || !sub.trim()) {
      throw new UnauthorizedException('Invalid token payload');
    }

    // Admin wins when a user holds both roles.
    const isAdmin = roles.includes('admin');

    if (!isObjectIdOrHexString(messageId)) {
      throw new BadRequestException('Invalid message ID');
    }

    if (!isAdmin) {
      const message = await this.messageModel.findById(messageId).exec();

      if (!message) {
        throw new NotFoundException('Message not found');
      }

      if (message.senderId !== sub) {
        throw new ForbiddenException('You can only delete your own messages');
      }

      await this.roomsService.validateRoomAccess(
        sub,
        message.roomId.toString(),
        undefined,
        roles,
      );
    }

    const filter = isAdmin
      ? { _id: messageId }
      : { _id: messageId, senderId: sub };
    const deleted = await this.messageModel.findOneAndDelete(filter).exec();

    if (!deleted) {
      throw new NotFoundException('Message not found');
    }

    return {
      messageId: deleted._id.toString(),
      roomId: deleted.roomId.toString(),
    };
  }
}
