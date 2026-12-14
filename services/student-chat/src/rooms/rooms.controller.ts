import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Post,
  Param,
  Req,
  Body,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';

import { RoomsService } from './rooms.service.js';
import { JwtGuard } from '../auth/jwt.guard.js';
import { CreateSubgroupDto } from './dto/create-subgroup.dto.js';

@ApiTags('rooms')
@ApiBearerAuth()
@Controller('rooms')
@UseGuards(JwtGuard)
export class RoomsController {
  constructor(
    private readonly roomsService: RoomsService,
  ) {}

  @Get('my-rooms')
  getMyRooms(@Req() request: any) {
    if (!request.user.roles.includes('student')) {
      throw new ForbiddenException('Students only');
    }

    return this.roomsService.getMyRooms(
      request.user.sub,
    );
  }

  @Post('join/:courseId')
  joinCourseRoom(
    @Req() request: any,
    @Param('courseId') courseId: string,
  ) {
    if (!request.user.roles.includes('student')) {
      throw new ForbiddenException('Students only');
    }

    return this.roomsService.joinCourseRoom(
      request.user.sub,
      courseId,
    );
  }

  @Post('subgroups')
  createSubgroup(
    @Req() request: any,
    @Body() dto: CreateSubgroupDto,
  ) {
    if (!request.user.roles.includes('student')) {
      throw new ForbiddenException('Students only');
    }

    return this.roomsService.createSubgroup(
      request.user.sub,
      dto,
    );
  }

  @Get(':parentRoomId/subgroups')
  getSubgroups(
    @Req() request: any,
    @Param('parentRoomId') parentRoomId: string,
  ) {
    if (!request.user.roles.includes('student')) {
      throw new ForbiddenException('Students only');
    }

    return this.roomsService.getSubgroups(
      request.user.sub,
      parentRoomId,
    );
  }

  @Post('subgroups/:subgroupId/join')
  joinSubgroup(
    @Req() request: any,
    @Param('subgroupId') subgroupId: string,
  ) {
    if (!request.user.roles.includes('student')) {
      throw new ForbiddenException('Students only');
    }

    return this.roomsService.joinSubgroup(
      request.user.sub,
      subgroupId,
    );
  }
}