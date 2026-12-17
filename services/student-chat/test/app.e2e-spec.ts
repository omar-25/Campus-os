import type { Server } from 'node:http';

import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { MessagesGateway } from '../src/messages/messages.gateway.js';
import { RoomsService } from '../src/rooms/rooms.service.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<Server>;
  let jwt: JwtService;
  const fixtureSubject = '66aa00112233445566778899';

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService({
          JWT_SECRET: 'student-chat-test',
          MONGODB_URI: 'mongodb://127.0.0.1:1/student_chat_test',
          NODE_ENV: 'production',
          AUTH_SERVICE_URL: 'http://auth.test',
          CHAT_DEV_ENROLLMENTS: JSON.stringify({
            [fixtureSubject]: ['CS425', 'CS455'],
          }),
        }),
      )
      .overrideProvider(getConnectionToken())
      .useValue({ models: {}, model: () => ({}), close: vi.fn() })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    jwt = app.get(JwtService);
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Campus OS Student Chat');
  });

  it('cannot list or join courses via the development fixture in production', async () => {
    const token = jwt.sign(
      { sub: fixtureSubject, roles: ['student'] },
      { expiresIn: 60 },
    );
    await request(app.getHttpServer())
      .get('/courses/my-courses')
      .set('Authorization', `Bearer ${token}`)
      .expect(200, { studentId: fixtureSubject, courses: [] });
    await request(app.getHttpServer())
      .post('/rooms/join/CS425')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('requires an authenticated admin on every room management route', async () => {
    const student = jwt.sign(
      { sub: 'ST001', roles: ['student'] },
      { expiresIn: 60 },
    );
    const http = request(app.getHttpServer());
    const base = '/admin/rooms';
    const room = `${base}/66aa00112233445566778899`;
    await http.get(base).expect(401);
    for (const call of [
      http.get(base),
      http.post(base),
      http.patch(room),
      http.delete(room),
      http.get(`${room}/members`),
      http.get(`${base}/accounts/search?email=test%40example.com`),
      http.post(`${room}/members`).send({ accountId: fixtureSubject }),
      http.patch(`${room}/members/ST001`),
      http.delete(`${room}/members/ST001`),
      http.get(`${room}/messages`),
      http.get(`${base}/subgroup-requests`),
      http.post(`${base}/subgroup-requests/${fixtureSubject}/approve`),
      http
        .post(`${base}/subgroup-requests/${fixtureSubject}/reject`)
        .send({ reason: 'An equivalent group exists' }),
      http.post(`${base}/subgroups`),
      http.patch(`${base}/subgroups/${fixtureSubject}`),
      http.delete(`${base}/subgroups/${fixtureSubject}`),
    ]) {
      await call.set('Authorization', `Bearer ${student}`).expect(403);
    }
  });

  it('submits a validated request as a student and lists only their requests', async () => {
    const http = request(app.getHttpServer());
    const student = `Bearer ${jwt.sign({ sub: 'ST001', roles: ['student'] }, { expiresIn: 60 })}`;
    const admin = `Bearer ${jwt.sign({ sub: 'ADMIN', roles: ['admin'] }, { expiresIn: 60 })}`;
    const fields = {
      parentRoomId: fixtureSubject,
      name: 'Study group',
      description: 'Review sessions',
    };
    const pending = {
      ...fields,
      _id: '6a0000000000000000000001',
      studentId: 'ST001',
      status: 'pending',
    };
    const rooms = app.get(RoomsService);
    const submit = vi
      .spyOn(rooms, 'requestSubgroup')
      .mockResolvedValue(pending as never);
    const list = vi
      .spyOn(rooms, 'getMySubgroupRequests')
      .mockResolvedValue([pending] as never);
    try {
      await http.post('/rooms/subgroups').send(fields).expect(401);
      await http
        .post('/rooms/subgroups')
        .set('Authorization', admin)
        .send(fields)
        .expect(403);
      await http
        .post('/rooms/subgroups')
        .set('Authorization', student)
        .send({ ...fields, studentId: 'ST002' })
        .expect(400);
      await http
        .post('/rooms/subgroups')
        .set('Authorization', student)
        .send({ ...fields, name: '   ' })
        .expect(400);
      await http
        .post('/rooms/subgroups')
        .set('Authorization', student)
        .send({ ...fields, name: ' Study group ' })
        .expect(201, pending);
      await http
        .get('/rooms/subgroup-requests')
        .set('Authorization', student)
        .expect(200, [pending]);
      expect(submit).toHaveBeenCalledExactlyOnceWith(
        'ST001',
        expect.objectContaining(fields),
      );
      expect(list).toHaveBeenCalledExactlyOnceWith('ST001');
    } finally {
      submit.mockRestore();
      list.mockRestore();
    }
  });

  it('applies admin decisions and notifies only after the service completes each decision', async () => {
    const http = request(app.getHttpServer());
    const auth = `Bearer ${jwt.sign({ sub: 'ADMIN', roles: ['admin'] }, { expiresIn: 60 })}`;
    const route = `/admin/rooms/subgroup-requests/${fixtureSubject}`;
    const approved = {
      _id: fixtureSubject,
      studentId: 'ST001',
      status: 'approved',
      subgroupId: '6a0000000000000000000002',
    };
    const rejected = {
      _id: fixtureSubject,
      studentId: 'ST001',
      status: 'rejected',
      rejectionReason: 'An equivalent group exists',
    };
    const rooms = app.get(RoomsService);
    const notify = vi
      .spyOn(app.get(MessagesGateway), 'notifySubgroupRequest')
      .mockImplementation(() => {});
    const approve = vi
      .spyOn(rooms, 'approveSubgroupRequest')
      .mockImplementation(async () => {
        expect(notify).not.toHaveBeenCalled();
        return approved as never;
      });
    const reject = vi
      .spyOn(rooms, 'rejectSubgroupRequest')
      .mockResolvedValue(rejected as never);
    const create = vi
      .spyOn(rooms, 'createAdminSubgroup')
      .mockResolvedValue({ _id: approved.subgroupId } as never);
    try {
      await http.post(`${route}/approve`).expect(401);
      await http
        .post(`${route}/approve`)
        .set('Authorization', auth)
        .expect(201, approved);
      await http
        .post(`${route}/reject`)
        .set('Authorization', auth)
        .send({ reason: '  ' })
        .expect(400);
      await http
        .post(`${route}/reject`)
        .set('Authorization', auth)
        .send({ reason: rejected.rejectionReason })
        .expect(201, rejected);
      const fields = { parentRoomId: fixtureSubject, name: 'Study group' };
      await http
        .post('/admin/rooms/subgroups')
        .set('Authorization', auth)
        .send(fields)
        .expect(201, { _id: approved.subgroupId });
      expect(approve).toHaveBeenCalledExactlyOnceWith(fixtureSubject, 'ADMIN');
      expect(reject).toHaveBeenCalledExactlyOnceWith(
        fixtureSubject,
        'ADMIN',
        rejected.rejectionReason,
      );
      expect(create).toHaveBeenCalledExactlyOnceWith(
        'ADMIN',
        expect.objectContaining(fields),
      );
      expect(notify.mock.calls).toEqual([[approved], [rejected]]);
    } finally {
      notify.mockRestore();
      approve.mockRestore();
      reject.mockRestore();
      create.mockRestore();
    }
  });

  it('looks up and grants room access to a verified Auth account as an administrator', async () => {
    const auth = `Bearer ${jwt.sign({ sub: 'test-admin', roles: ['admin'] }, { expiresIn: 60 })}`;
    const account = {
      id: fixtureSubject,
      name: 'Test Recipient',
      email: 'test@example.com',
    };
    const grantedAt = new Date();
    const roomId = '6a0000000000000000000001';
    const member = {
      roomId,
      studentId: account.id,
      displayName: account.name,
      grantedBy: 'test-admin',
      grantedAt,
    };
    const fetchAuth = vi
      .fn()
      .mockResolvedValueOnce(Response.json(account))
      .mockResolvedValueOnce(Response.json([account]))
      .mockResolvedValueOnce(Response.json([]));
    vi.stubGlobal('fetch', fetchAuth);
    const grant = vi
      .spyOn(app.get(RoomsService), 'grantRoomAccess')
      .mockResolvedValue(member);
    const notify = vi
      .spyOn(app.get(MessagesGateway), 'notifyGranted')
      .mockImplementation(() => {});
    try {
      const http = request(app.getHttpServer());
      const base = '/admin/rooms';
      await http
        .get(`${base}/accounts/search`)
        .query({ email: account.email })
        .set('Authorization', auth)
        .expect(200, account);
      await http
        .post(`${base}/${roomId}/members`)
        .set('Authorization', auth)
        .send({ accountId: account.id, grantedBy: 'forged' })
        .expect(400);
      await http
        .post(`${base}/${roomId}/members`)
        .set('Authorization', auth)
        .send({ accountId: account.id })
        .expect(201, { ...member, grantedAt: grantedAt.toISOString() });
      await http
        .post(`${base}/${roomId}/members`)
        .set('Authorization', auth)
        .send({ accountId: '6a0000000000000000000002' })
        .expect(404);
      expect(
        fetchAuth.mock.calls.map(([url, init]) => [
          url.pathname,
          url.searchParams.toString(),
          init.headers.Authorization,
        ]),
      ).toEqual([
        ['/auth/users', 'email=test%40example.com', auth],
        ['/auth/users/lookup', `ids=${account.id}`, auth],
        ['/auth/users/lookup', 'ids=6a0000000000000000000002', auth],
      ]);
      expect(grant).toHaveBeenCalledExactlyOnceWith(
        roomId,
        'test-admin',
        account,
      );
      expect(notify).toHaveBeenCalledExactlyOnceWith(member);
    } finally {
      vi.unstubAllGlobals();
      grant.mockRestore();
      notify.mockRestore();
    }
  });

  it.each([
    { roles: ['student'], roomsStatus: 403, coursesStatus: 200 },
    { roles: ['admin'], roomsStatus: 200, coursesStatus: 403 },
    { roles: ['student', 'admin'], roomsStatus: 200, coursesStatus: 200 },
  ])(
    'enforces course and room management access for $roles',
    async ({ roles, roomsStatus, coursesStatus }) => {
      const studentId = 'ST001';
      const token = jwt.sign({ sub: studentId, roles }, { expiresIn: 60 });
      const list = vi
        .spyOn(app.get(RoomsService), 'getAdminRooms')
        .mockResolvedValue([]);
      try {
        const http = request(app.getHttpServer());
        const authorization = `Bearer ${token}`;
        const rooms = await http
          .get('/admin/rooms')
          .set('Authorization', authorization)
          .expect(roomsStatus);
        if (roomsStatus === 200) expect(rooms.body).toEqual([]);
        expect(list).toHaveBeenCalledTimes(roomsStatus === 200 ? 1 : 0);
        const courses = await http
          .get('/courses/my-courses')
          .set('Authorization', authorization)
          .expect(coursesStatus);
        if (coursesStatus === 200) {
          expect(courses.body).toEqual({
            studentId,
            courses: ['CS425', 'CS455', 'CS489'],
          });
        }
      } finally {
        list.mockRestore();
      }
    },
  );

  it('lets an admin create a validated course room with their verified identity', async () => {
    const token = jwt.sign(
      { sub: 'test-admin', roles: ['admin'] },
      { expiresIn: 60 },
    );
    const dto = {
      courseId: 'CS425',
      name: 'Algorithms',
      description: 'Course chat',
    };
    const create = vi
      .spyOn(app.get(RoomsService), 'createCourseRoom')
      .mockResolvedValueOnce({ ...dto, _id: fixtureSubject } as never);
    try {
      const route = request(app.getHttpServer());
      await route
        .post('/admin/rooms')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...dto, createdBy: 'forged' })
        .expect(400);
      await route
        .post('/admin/rooms')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...dto, name: ' Algorithms ' })
        .expect(201)
        .expect({ ...dto, _id: fixtureSubject });
      expect(create).toHaveBeenCalledOnce();
      expect(create).toHaveBeenCalledWith(
        'test-admin',
        expect.objectContaining(dto),
      );
    } finally {
      create.mockRestore();
    }
  });

  afterAll(async () => {
    await app?.close();
  });
});
