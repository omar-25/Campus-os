import { ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Get,
  UseGuards,
  Req,
} from '@nestjs/common';
import { AppService } from './app.service.js';
import { JwtGuard } from './auth/jwt.guard.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return 'Campus OS Student Chat';
  }

  @Get('auth-test')
  @ApiBearerAuth()
  @UseGuards(JwtGuard)
  testAuth(@Req() request: any) {
    return {
      message: 'Authentication successful',
      user: request.user,
    };
  }
}