import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ReplyNotifier } from '../notifications/reply-notifier.js';
import { PostsModule } from '../posts/posts.module.js';
import { RepliesController } from './replies.controller.js';
import { RepliesService } from './replies.service.js';

@Module({
  imports: [AuthModule, PostsModule],
  controllers: [RepliesController],
  providers: [RepliesService, ReplyNotifier],
})
export class RepliesModule {}
