import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const STUDENT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const COURSE_CODE = /^[A-Z][A-Z0-9-]*$/;
const FIXTURE_ERROR =
  'CHAT_DEV_ENROLLMENTS must be a JSON object mapping student IDs to nonempty arrays of course codes';

@Injectable()
export class CoursesService {
  private readonly studentCourses = new Map<string, string[]>([
    ['ST001', ['CS425', 'CS455', 'CS489']],
    ['ST002', ['CS425', 'CS401']],
    ['ST003', ['CS455', 'CS489']],
  ]);

  constructor(config: ConfigService) {
    if (config.get('NODE_ENV') !== 'development') return;

    const raw = config.get<string>('CHAT_DEV_ENROLLMENTS');
    if (raw === undefined) return;

    let enrollments: unknown;
    try {
      enrollments = JSON.parse(raw);
    } catch {
      throw new Error(FIXTURE_ERROR);
    }

    if (
      !enrollments ||
      typeof enrollments !== 'object' ||
      Array.isArray(enrollments)
    ) {
      throw new Error(FIXTURE_ERROR);
    }

    for (const [studentId, courses] of Object.entries(enrollments)) {
      if (
        !STUDENT_ID.test(studentId) ||
        !Array.isArray(courses) ||
        courses.length === 0 ||
        !courses.every(
          (course: unknown) =>
            typeof course === 'string' && COURSE_CODE.test(course),
        )
      ) {
        throw new Error(FIXTURE_ERROR);
      }

      const existing = this.getStudentCourses(studentId);
      this.studentCourses.set(studentId, [
        ...new Set([...existing, ...courses]),
      ]);
    }
  }

  getStudentCourses(studentId: string): string[] {
    return this.studentCourses.get(studentId) ?? [];
  }

  hasCourseAccess(studentId: string, courseId: string): boolean {
    return this.getStudentCourses(studentId).includes(courseId);
  }
}
