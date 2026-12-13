import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { isObjectIdOrHexString } from 'mongoose';
import type { Connection, Model } from 'mongoose';
import { canDeleteContent } from '../auth/jwt.guard.js';
import type { AuthenticatedUser } from '../auth/jwt.guard.js';
import { ReplyNotifier } from '../notifications/reply-notifier.js';
import { Post } from '../posts/schemas/post.schema.js';
import { Reply } from './schemas/reply.schema.js';

@Injectable()
export class RepliesService {
  private readonly logger = new Logger(RepliesService.name);

  constructor(
    @InjectModel(Post.name) private readonly postModel: Model<Post>,
    @InjectModel(Reply.name) private readonly replyModel: Model<Reply>,
    @InjectConnection() private readonly connection: Connection,
    private readonly notifier: ReplyNotifier,
  ) {}

  async create(postId: string, authorId: string, body: string) {
    this.validatePostId(postId);

    const { reply, recipientId } = await this.connection.transaction(
      async (session) => {
        // A real parent write shares a write conflict with future post deletion.
        const post = await this.postModel
          .findOneAndUpdate(
            { _id: postId },
            { $inc: { __v: 1 } },
            { session, timestamps: false, projection: { authorId: 1 } },
          )
          .exec();
        if (!post) {
          throw new NotFoundException('Post not found');
        }

        const [reply] = await this.replyModel.create(
          [{ postId: post._id, authorId, body }],
          { session },
        );
        return { reply, recipientId: post.authorId };
      },
    );

    if (recipientId !== authorId) {
      const replyId = reply._id.toHexString();
      try {
        const status = await this.notifier.notify({
          type: 'help-hub.reply.created',
          recipientId,
          actorId: authorId,
          postId: reply.postId.toHexString(),
          replyId,
        });
        if (status === 'unavailable') {
          this.logger.warn(
            `Notification delivery unavailable for reply ${replyId}`,
          );
        }
      } catch {
        this.logger.warn(`Notification delivery failed for reply ${replyId}`);
      }
    }

    return reply;
  }

  async findAll(postId: string) {
    this.validatePostId(postId);

    const post = await this.postModel.exists({ _id: postId }).exec();
    if (!post) {
      throw new NotFoundException('Post not found');
    }

    return this.replyModel
      .find({ postId: post._id })
      .sort({ createdAt: 1, _id: 1 })
      .exec();
  }

  async delete(replyId: string, user: AuthenticatedUser) {
    if (!isObjectIdOrHexString(replyId)) {
      throw new BadRequestException('Invalid reply ID');
    }

    const reply = await this.replyModel.findById(replyId, 'authorId').exec();
    if (!reply) {
      throw new NotFoundException('Reply not found');
    }
    if (!canDeleteContent(user, reply.authorId)) {
      throw new ForbiddenException('You cannot delete this reply');
    }

    const result = await this.replyModel
      .deleteOne({ _id: reply._id, authorId: reply.authorId })
      .exec();
    if (result.deletedCount === 0) {
      throw new NotFoundException('Reply not found');
    }

    return { success: true, replyId: reply._id.toHexString() };
  }

  private validatePostId(postId: string): void {
    if (!isObjectIdOrHexString(postId)) {
      throw new BadRequestException('Invalid post ID');
    }
  }
}
