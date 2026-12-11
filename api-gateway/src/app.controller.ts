import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return 'Campus OS API Gateway';
  }

  @Get('health')
  getHealth() {
    return this.appService.getHealth();
  }
}