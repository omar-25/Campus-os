import { Injectable } from '@nestjs/common';

@Injectable()
export class CoursesService {
  private readonly studentCourses: Record<string, string[]> = {
    ST001: ['CS425', 'CS455', 'CS489'],
    ST002: ['CS425', 'CS401'],
    ST003: ['CS455', 'CS489'],
  };

  getStudentCourses(studentId: string): string[] {
    return this.studentCourses[studentId] ?? [];
  }

  hasCourseAccess(studentId: string, courseId: string): boolean {
    return this.getStudentCourses(studentId).includes(courseId);
  }
}