import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AdminRoleGuard } from '../auth/admin-role.guard.js';
import { AuthAccountsService } from '../auth/auth-accounts.service.js';
import { JwtGuard } from '../auth/jwt.guard.js';
import { RoomsService } from '../rooms/rooms.service.js';
import {
  CreateSubgroupDto,
  RejectSubgroupDto,
} from '../rooms/dto/create-subgroup.dto.js';
import {
  CreateCourseRoomDto,
  EditCourseRoomDto,
  FindChatAccountDto,
  GrantRoomAccessDto,
  MuteMemberDto,
} from '../rooms/dto/manage-room.dto.js';
import { MessagesService } from './messages.service.js';
import { MessagesGateway } from './messages.gateway.js';

@ApiTags('chat administration')
@ApiBearerAuth()
@Controller('admin/rooms')
@UseGuards(JwtGuard, AdminRoleGuard)
export class ChatAdminController {
  constructor(
    private readonly rooms: RoomsService,
    private readonly messages: MessagesService,
    private readonly gateway: MessagesGateway,
    private readonly accounts: AuthAccountsService,
  ) {}

  @Get()
  listRooms() {
    return this.rooms.getAdminRooms();
  }

  @Get('subgroup-requests')
  listSubgroupRequests() {
    return this.rooms.getPendingSubgroupRequests();
  }

  @Post('subgroup-requests/:requestId/approve')
  async approveSubgroupRequest(
    @Req() request: { user: { sub: string } },
    @Param('requestId') requestId: string,
  ) {
    const approved = await this.rooms.approveSubgroupRequest(
      requestId,
      request.user.sub,
    );
    this.gateway.notifySubgroupRequest(approved);
    return approved;
  }

  @Post('subgroup-requests/:requestId/reject')
  async rejectSubgroupRequest(
    @Req() request: { user: { sub: string } },
    @Param('requestId') requestId: string,
    @Body() dto: RejectSubgroupDto,
  ) {
    const rejected = await this.rooms.rejectSubgroupRequest(
      requestId,
      request.user.sub,
      dto.reason,
    );
    this.gateway.notifySubgroupRequest(rejected);
    return rejected;
  }

  @Post('subgroups')
  async createSubgroup(
    @Req() request: { user: { sub: string } },
    @Body() dto: CreateSubgroupDto,
  ) {
    const subgroup = await this.rooms.createAdminSubgroup(
      request.user.sub,
      dto,
    );
    if (subgroup.parentRoomId)
      this.gateway.notifySubgroupsChanged(subgroup.parentRoomId);
    return subgroup;
  }

  @Patch('subgroups/:roomId')
  async editSubgroup(
    @Param('roomId') roomId: string,
    @Body() dto: EditCourseRoomDto,
  ) {
    const subgroup = await this.rooms.editCourseRoom(roomId, dto, 'subgroup');
    if (subgroup.parentRoomId)
      this.gateway.notifySubgroupsChanged(subgroup.parentRoomId);
    return subgroup;
  }

  @Delete('subgroups/:roomId')
  async deleteSubgroup(@Param('roomId') roomId: string) {
    const deleted = await this.rooms.deleteSubgroup(roomId);
    this.gateway.notifyRoomsDeleted(deleted);
    if (deleted.parentRoomId)
      this.gateway.notifySubgroupsChanged(deleted.parentRoomId);
    return { roomIds: deleted.roomIds };
  }

  @Post()
  createRoom(
    @Req() request: { user: { sub: string } },
    @Body() dto: CreateCourseRoomDto,
  ) {
    return this.rooms.createCourseRoom(request.user.sub, dto);
  }

  @Patch(':roomId')
  editRoom(@Param('roomId') roomId: string, @Body() dto: EditCourseRoomDto) {
    return this.rooms.editCourseRoom(roomId, dto);
  }

  @Delete(':roomId')
  async deleteRoom(@Param('roomId') roomId: string) {
    const deleted = await this.rooms.deleteCourseRoom(roomId);
    this.gateway.notifyRoomsDeleted(deleted);
    for (const request of deleted.canceledRequests)
      this.gateway.notifySubgroupRequest(request);
    return { roomIds: deleted.roomIds };
  }

  @Get(':roomId/members')
  async listMembers(
    @Param('roomId') roomId: string,
    @Headers('authorization') authorization: string,
  ) {
    const members = await this.gateway.roomMembers(roomId);
    const names = await this.accounts.names(
      authorization,
      members
        .filter(({ displayName }) => !displayName)
        .map(({ studentId }) => studentId),
    );
    return members.map((member) => ({
      ...member,
      displayName: member.displayName ?? names.get(member.studentId),
    }));
  }

  @Get('accounts/search')
  findAccount(
    @Headers('authorization') authorization: string,
    @Query() query: FindChatAccountDto,
  ) {
    return this.accounts.byEmail(authorization, query.email);
  }

  @Post(':roomId/members')
  async addMember(
    @Req() request: { user: { sub: string } },
    @Headers('authorization') authorization: string,
    @Param('roomId') roomId: string,
    @Body() dto: GrantRoomAccessDto,
  ) {
    const account = await this.accounts.byId(authorization, dto.accountId);
    const member = await this.rooms.grantRoomAccess(
      roomId,
      request.user.sub,
      account,
    );
    this.gateway.notifyGranted(member);
    return member;
  }

  @Patch(':roomId/members/:studentId')
  async setMuted(
    @Param('roomId') roomId: string,
    @Param('studentId') studentId: string,
    @Body() dto: MuteMemberDto,
  ) {
    const updated = await this.rooms.setMuted(roomId, studentId, dto.muted);
    this.gateway.notifyMuted(updated);
    return updated;
  }

  @Delete(':roomId/members/:studentId')
  async kickMember(
    @Param('roomId') roomId: string,
    @Param('studentId') studentId: string,
  ) {
    return this.gateway.kickMember(roomId, studentId);
  }

  @Get(':roomId/messages')
  async listMessages(
    @Param('roomId') roomId: string,
    @Headers('authorization') authorization: string,
  ) {
    const messages = await this.messages.getAdminMessages(roomId);
    const names = await this.accounts.names(
      authorization,
      messages
        .filter(({ senderName }) => !senderName)
        .map(({ senderId }) => senderId),
    );
    return messages.map((message) => ({
      ...message.toObject(),
      senderName: message.senderName ?? names.get(message.senderId),
    }));
  }
}
