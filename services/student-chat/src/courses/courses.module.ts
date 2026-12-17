import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CoursesService } from './courses.service.js';
import { CoursesController } from './courses.controller.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({
  imports: [ConfigModule, AuthModule],
  controllers: [CoursesController],
  providers: [CoursesService],
  exports: [CoursesService],
})
export class CoursesModule {}
