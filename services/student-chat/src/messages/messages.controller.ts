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
  ForbiddenException,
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
  sendMessage(
    @Req() request: any,
    @Body() dto: SendMessageDto,
  ) {
    if (!request.user.roles.includes('student')) {
      throw new ForbiddenException('Students only');
    }

    return this.messagesService.sendMessage(
      request.user.sub,
      dto,
    );
  }

  // Retrieve room message history
  @Get(':roomId')
  getMessages(
    @Req() request: any,
    @Param('roomId') roomId: string,
  ) {
    if (!request.user.roles.includes('student')) {
      throw new ForbiddenException('Students only');
    }

    return this.messagesService.getMessages(
      request.user.sub,
      roomId,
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
