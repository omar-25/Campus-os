import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtGuard, studentOnly } from '../auth/jwt.guard.js';
import type { AuthenticatedUser } from '../auth/jwt.guard.js';
import { CreatePostDto } from './dto/create-post.dto.js';
import { SearchPostsDto } from './dto/search-posts.dto.js';
import { PostsService } from './posts.service.js';

@ApiTags('posts')
@ApiBearerAuth()
@Controller('posts')
@UseGuards(JwtGuard)
export class PostsController {
  constructor(private readonly postsService: PostsService) {}

  @Post()
  @UseGuards(studentOnly)
  create(
    @Req() request: { user: AuthenticatedUser },
    @Body() dto: CreatePostDto,
  ) {
    return this.postsService.create(request.user.sub, dto);
  }

  @Get()
  findAll() {
    return this.postsService.findAll();
  }

  @Get('search')
  search(@Query() query: SearchPostsDto) {
    return this.postsService.search(query.q);
  }

  @Get(':postId')
  findById(@Param('postId') postId: string) {
    return this.postsService.findById(postId);
  }

  @Delete(':postId')
  deletePost(
    @Param('postId') postId: string,
    @Req() request: { user: AuthenticatedUser },
  ) {
    return this.postsService.delete(postId, request.user);
  }
}
