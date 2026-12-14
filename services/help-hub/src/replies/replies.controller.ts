import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtGuard, studentOnly } from '../auth/jwt.guard.js';
import type { AuthenticatedUser } from '../auth/jwt.guard.js';
import { CreateReplyDto } from './dto/create-reply.dto.js';
import { RepliesService } from './replies.service.js';

@ApiTags('replies')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtGuard)
export class RepliesController {
  constructor(private readonly repliesService: RepliesService) {}

  @Post('posts/:postId/replies')
  @UseGuards(studentOnly)
  create(
    @Param('postId') postId: string,
    @Req() request: { user: AuthenticatedUser },
    @Body() dto: CreateReplyDto,
  ) {
    return this.repliesService.create(postId, request.user.sub, dto.body);
  }

  @Get('posts/:postId/replies')
  findAll(@Param('postId') postId: string) {
    return this.repliesService.findAll(postId);
  }

  @Delete('replies/:replyId')
  deleteReply(
    @Param('replyId') replyId: string,
    @Req() request: { user: AuthenticatedUser },
  ) {
    return this.repliesService.delete(replyId, request.user);
  }
}
