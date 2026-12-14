import { Injectable } from '@nestjs/common';

export interface ReplyCreatedNotification {
  type: 'help-hub.reply.created';
  recipientId: string;
  actorId: string;
  postId: string;
  replyId: string;
}

@Injectable()
export class ReplyNotifier {
  notify(
    _event: ReplyCreatedNotification,
  ): Promise<'delivered' | 'unavailable'> {
    return Promise.resolve('unavailable');
  }
}
