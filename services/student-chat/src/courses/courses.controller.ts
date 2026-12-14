import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  Controller,
  Get,
  Req,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { CoursesService } from './courses.service.js';
import { JwtGuard } from '../auth/jwt.guard.js';

@ApiTags('courses')
@ApiBearerAuth()
@Controller('courses')
@UseGuards(JwtGuard)
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Get('my-courses')
  getMyCourses(@Req() request: any) {
    if (!request.user.roles.includes('student')) {
      throw new ForbiddenException('Only students can access courses');
    }

    return {
      studentId: request.user.sub,
      courses: this.coursesService.getStudentCourses(
        request.user.sub,
      ),
    };
  }
}