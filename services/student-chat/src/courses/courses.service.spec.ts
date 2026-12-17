import { ConfigService } from '@nestjs/config';
import { CoursesService } from './courses.service.js';

const subject = '66aa00112233445566778899';
const enrollments = JSON.stringify({
  [subject]: ['CS425', 'CS455', 'CS425'],
  ST001: ['CS425', 'CS401'],
});

function makeService(mode: string, fixture?: string) {
  return new CoursesService(
    new ConfigService({ NODE_ENV: mode, CHAT_DEV_ENROLLMENTS: fixture }),
  );
}

describe('CoursesService', () => {
  it('returns the existing roster in development when no fixture is set', () => {
    const service = makeService('development');

    expect(service.getStudentCourses('ST002')).toEqual(['CS425', 'CS401']);
    expect(service.getStudentCourses(subject)).toEqual([]);
  });

  it('adds unique courses to the exact subject and preserves existing enrollments', () => {
    const service = makeService('development', enrollments);

    expect(service.getStudentCourses(subject)).toEqual(['CS425', 'CS455']);
    expect(service.hasCourseAccess(subject, 'CS455')).toBe(true);
    expect(service.hasCourseAccess(subject, 'CS489')).toBe(false);
    expect(service.hasCourseAccess(subject.toUpperCase(), 'CS425')).toBe(false);
    expect(service.getStudentCourses('ST001')).toEqual([
      'CS425',
      'CS455',
      'CS489',
      'CS401',
    ]);
    expect(service.getStudentCourses('ST003')).toEqual(['CS455', 'CS489']);
  });

  it.each(['production', 'test', 'staging', 'Development', ''])(
    'ignores the fixture when NODE_ENV is %j',
    (mode) => {
      const service = makeService(mode, enrollments);

      expect(service.getStudentCourses(subject)).toEqual([]);
      expect(service.hasCourseAccess(subject, 'CS425')).toBe(false);
      expect(service.hasCourseAccess('ST001', 'CS401')).toBe(false);
      expect(service.hasCourseAccess('ST001', 'CS455')).toBe(true);
    },
  );

  it('ignores invalid development fixture values in production', () => {
    const service = makeService('production', 'invalid JSON');
    expect(service.getStudentCourses(subject)).toEqual([]);
  });

  it.each([
    '',
    '{Broken JSON',
    'null',
    '[]',
    '{"":["CS425"]}',
    '{" id":["CS425"]}',
    '{"student":[]}',
    '{"student":"CS425"}',
    '{"student":[42]}',
    '{"student":[""]}',
    '{"student":["CS425 "]}',
  ])('rejects a malformed development fixture', (raw) => {
    expect(() => makeService('development', raw)).toThrow(
      'CHAT_DEV_ENROLLMENTS must be a JSON object',
    );
  });
});
