import { Body, Controller, Get, Header, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CampusTokenGuard, CampusUserId, Roles } from '../auth/campus-token.guard.js';
import { ReplyToComplaintDto, UpdateComplaintStatusDto } from './complaint.dto.js';
import { ComplaintsService } from './complaints.service.js';

@ApiTags('Complaint administration')
@ApiBearerAuth()
@Controller('admin')
@Roles(['admin'])
@UseGuards(CampusTokenGuard)
export class AdminComplaintsController {
  constructor(private readonly complaints: ComplaintsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list() {
    return this.complaints.listForAdmin();
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  get(@Param('id') id: string) {
    return this.complaints.getForAdmin(id);
  }

  @Post(':id/replies')
  @Header('Cache-Control', 'private, no-store')
  reply(@CampusUserId() adminId: string, @Param('id') id: string, @Body() body: ReplyToComplaintDto) {
    return this.complaints.reply(adminId, id, body.message);
  }

  @Patch(':id/status')
  @Header('Cache-Control', 'private, no-store')
  setStatus(@Param('id') id: string, @Body() body: UpdateComplaintStatusDto) {
    return this.complaints.setStatus(id, body.status);
  }
}
