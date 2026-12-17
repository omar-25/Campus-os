import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Req,
  UseGuards,
} from '@nestjs/common';

import { MessagesService } from './messages.service.js';
import { MessagesGateway } from './messages.gateway.js';
import { JwtGuard } from '../auth/jwt.guard.js';
import { SendMessageDto } from './dto/send-message.dto.js';

@ApiTags('messages')
@ApiBearerAuth()
@Controller('messages')
@UseGuards(JwtGuard)
export class MessagesController {
  constructor(
    private readonly messagesService: MessagesService,
    private readonly messagesGateway: MessagesGateway,
  ) {}

  // Send a message
  @Post()
  async sendMessage(
    @Req()
    request: {
      user: { sub: string; roles: string[] };
      headers?: { authorization?: string };
    },
    @Body() dto: SendMessageDto,
  ) {
    const message = await this.messagesService.sendMessage(
      request.user.sub,
      dto,
      request.user.roles,
      request.headers?.authorization,
    );
    this.messagesGateway.clearTyping(String(message.roomId), request.user.sub);
    return message;
  }

  // Retrieve room message history
  @Get(':roomId')
  getMessages(
    @Req() request: { user: { sub: string; roles: string[] } },
    @Param('roomId') roomId: string,
  ) {
    return this.messagesService.getMessages(
      request.user.sub,
      roomId,
      request.user.roles,
    );
  }

  @Delete(':messageId')
  async deleteMessage(
    @Req() request: { user: { sub: string; roles: string[] } },
    @Param('messageId') messageId: string,
  ) {
    const deletion = await this.messagesService.deleteMessage(
      request.user,
      messageId,
    );
    this.messagesGateway.notifyMessageDeleted(deletion);

    return { success: true, ...deletion };
  }
}
