import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { isObjectIdOrHexString } from 'mongoose';
import type { Connection, Model } from 'mongoose';
import { canDeleteContent } from '../auth/jwt.guard.js';
import type { AuthenticatedUser } from '../auth/jwt.guard.js';
import { Reply } from '../replies/schemas/reply.schema.js';
import type { CreatePostDto } from './dto/create-post.dto.js';
import { Post } from './schemas/post.schema.js';

const newestFirst = { createdAt: -1, _id: -1 } as const;

@Injectable()
export class PostsService {
  constructor(
    @InjectModel(Post.name) private readonly postModel: Model<Post>,
    @InjectModel(Reply.name) private readonly replyModel: Model<Reply>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  create(authorId: string, { title, body, category }: CreatePostDto) {
    return this.postModel.create({ authorId, title, body, category });
  }

  findAll() {
    return this.postModel.find().sort(newestFirst).exec();
  }

  search(keyword: string) {
    const escaped = keyword
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replaceAll('\0', '\\x00');
    const match = { $regex: escaped, $options: 'i' };

    return this.postModel
      .find({ $or: [{ title: match }, { body: match }] })
      .sort(newestFirst)
      .exec();
  }

  async findById(postId: string) {
    this.validatePostId(postId);

    const post = await this.postModel.findById(postId).exec();
    if (!post) {
      throw new NotFoundException('Post not found');
    }

    return post;
  }

  async delete(postId: string, user: AuthenticatedUser) {
    this.validatePostId(postId);

    return this.connection.transaction(async (session) => {
      const post = await this.postModel
        .findById(postId, 'authorId', { session })
        .exec();
      if (!post) {
        throw new NotFoundException('Post not found');
      }
      if (!canDeleteContent(user, post.authorId)) {
        throw new ForbiddenException('You cannot delete this post');
      }

      // Reply creation writes this same parent before inserting a reply.
      const result = await this.postModel
        .deleteOne({ _id: post._id }, { session })
        .exec();
      if (result.deletedCount === 0) {
        throw new NotFoundException('Post not found');
      }
      await this.replyModel
        .deleteMany({ postId: post._id }, { session })
        .exec();

      return { success: true, postId: post._id.toHexString() };
    });
  }

  private validatePostId(postId: string): void {
    if (!isObjectIdOrHexString(postId)) {
      throw new BadRequestException('Invalid post ID');
    }
  }
}
