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

@Injectable()
export class MessagesService {
  constructor(
    @InjectModel(Message.name)
    private readonly messageModel: Model<MessageDocument>,

    private readonly roomsService: RoomsService,
  ) {}

  // Send and store a message
  async sendMessage(
    studentId: string,
    dto: SendMessageDto,
  ) {
    const room = await this.roomsService.validateRoomAccess(
      studentId,
      dto.roomId,
    );

    const message = await this.messageModel.create({
      roomId: room._id,
      senderId: studentId,
      content: dto.content,
    });

    return message;
  }

  // Retrieve message history
  async getMessages(
    studentId: string,
    roomId: string,
  ) {
    const room = await this.roomsService.validateRoomAccess(
      studentId,
      roomId,
    );

    const messages = await this.messageModel
      .find({ roomId: room._id })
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

    if (!isAdmin && !roles.includes('student')) {
      throw new ForbiddenException(
        'Only students and administrators can delete messages',
      );
    }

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
      );
    }

    const filter = isAdmin
      ? { _id: messageId }
      : { _id: messageId, senderId: sub };
    const deleted = await this.messageModel
      .findOneAndDelete(filter)
      .exec();

    if (!deleted) {
      throw new NotFoundException('Message not found');
    }

    return {
      messageId: deleted._id.toString(),
      roomId: deleted.roomId.toString(),
    };
  }
}
