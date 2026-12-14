import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { CoursesController } from './courses.controller.js';
import { CoursesService } from './courses.service.js';

describe('CoursesController', () => {
  let controller: CoursesController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CoursesController],
      providers: [CoursesService, JwtService],
    }).compile();

    controller = module.get<CoursesController>(CoursesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('returns the courses for the authenticated student', () => {
    expect(
      controller.getMyCourses({ user: { sub: 'ST002', roles: ['student'] } }),
    ).toEqual({ studentId: 'ST002', courses: ['CS425', 'CS401'] });
  });
});
