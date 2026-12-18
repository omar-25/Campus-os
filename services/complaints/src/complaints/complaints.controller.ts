import { Body, Controller, Get, Header, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CampusTokenGuard, CampusUserId, Roles } from '../auth/campus-token.guard.js';
import { CreateComplaintDto, WatchComplaintsDto } from './complaint.dto.js';
import { ComplaintsService } from './complaints.service.js';

@ApiTags('Student complaints')
@ApiBearerAuth()
@Controller()
@Roles(['student'])
@UseGuards(CampusTokenGuard)
export class ComplaintsController {
  constructor(private readonly complaints: ComplaintsService) {}

  @Post()
  submit(@CampusUserId() studentId: string, @Body() body: CreateComplaintDto) {
    return this.complaints.submit(studentId, body);
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  listMine(@CampusUserId() studentId: string) {
    return this.complaints.listMine(studentId);
  }

  @Get('updates')
  @Header('Cache-Control', 'private, no-store')
  async watchMine(
    @CampusUserId() studentId: string,
    @Query() { revision }: WatchComplaintsDto,
    @Res() response: Response,
  ) {
    const request = new AbortController();
    const onClose = () => request.abort();
    response.once('close', onClose);
    try {
      const snapshot = await this.complaints.watchMine(studentId, revision, request.signal);
      if (request.signal.aborted) return;
      if (snapshot) response.json(snapshot);
      else response.status(204).end();
    } finally {
      response.off('close', onClose);
    }
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  getMine(@CampusUserId() studentId: string, @Param('id') id: string) {
    return this.complaints.getMine(studentId, id);
  }
}
