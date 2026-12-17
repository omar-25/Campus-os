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
  constructor(private readonly roomsService: RoomsService) {}

  @Get('my-rooms')
  getMyRooms(@Req() request: { user: { sub: string; roles: string[] } }) {
    return this.roomsService.getMyRooms(request.user.sub, request.user.roles);
  }

  @Get('available')
  getAvailableRooms(
    @Req() request: { user: { sub: string; roles: string[] } },
  ) {
    if (!request.user.roles.includes('student')) {
      throw new ForbiddenException('Students only');
    }
    return this.roomsService.getAvailableRooms(request.user.sub);
  }

  @Post('join/:courseId')
  joinCourseRoom(@Req() request: any, @Param('courseId') courseId: string) {
    if (!request.user.roles.includes('student')) {
      throw new ForbiddenException('Students only');
    }

    return this.roomsService.joinCourseRoom(request.user.sub, courseId);
  }

  @Post('subgroups')
  requestSubgroup(
    @Req() request: { user: { sub: string; roles: string[] } },
    @Body() dto: CreateSubgroupDto,
  ) {
    if (!request.user.roles.includes('student')) {
      throw new ForbiddenException('Students only');
    }

    return this.roomsService.requestSubgroup(request.user.sub, dto);
  }

  @Get('subgroup-requests')
  getMySubgroupRequests(
    @Req() request: { user: { sub: string; roles: string[] } },
  ) {
    if (!request.user.roles.includes('student')) {
      throw new ForbiddenException('Students only');
    }
    return this.roomsService.getMySubgroupRequests(request.user.sub);
  }

  @Get(':parentRoomId/subgroups')
  getSubgroups(
    @Req() request: any,
    @Param('parentRoomId') parentRoomId: string,
  ) {
    if (!request.user.roles.includes('student')) {
      throw new ForbiddenException('Students only');
    }

    return this.roomsService.getSubgroups(request.user.sub, parentRoomId);
  }

  @Post('subgroups/:subgroupId/join')
  joinSubgroup(@Req() request: any, @Param('subgroupId') subgroupId: string) {
    if (!request.user.roles.includes('student')) {
      throw new ForbiddenException('Students only');
    }

    return this.roomsService.joinSubgroup(request.user.sub, subgroupId);
  }
}
