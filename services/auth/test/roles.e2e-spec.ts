import type { Server } from 'node:http';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuthModule } from '../src/auth/auth.module.js';
import { UsersRepository } from '../src/users/user.repositoy.js';
import { User } from '../src/users/users.schema.js';
import { PasswordReset } from '../src/password/password-reset.schema.js';
import { PendingSignup } from '../src/signup/pending-signup.schema.js';

describe('User administration (e2e)', () => {
  let app: INestApplication<Server>;
  let jwt: JwtService;
  let users: Record<
    string,
    { id: string; email?: string; password?: string; roles: string[] }
  >;

  const repository = {
    findById: async (id: string) => users[id] ?? null,
    findByEmail: async (email: string) =>
      Object.values(users).find((user) => user.email === email) ?? null,
    findByIds: async (ids: string[]) =>
      Object.values(users).filter((user) => ids.includes(user.id)),
    addRole: async (id: string, role: string) => {
      const user = users[id];
      if (user && !user.roles.includes(role)) user.roles.push(role);
      return user ?? null;
    },
    removeRole: async (id: string, role: string) => {
      const user = users[id];
      if (!user || user.roles.length < 2) return null;
      user.roles = user.roles.filter((held) => held !== role);
      return user;
    },
  };

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          ignoreEnvVars: true,
          load: [() => ({ JWT_SECRET: 'auth-test' })],
        }),
        AuthModule,
      ],
    })
      .overrideProvider(UsersRepository)
      .useValue(repository)
      .overrideProvider(getModelToken(User.name))
      .useValue({})
      .overrideProvider(getModelToken(PasswordReset.name))
      .useValue({})
      .overrideProvider(getModelToken(PendingSignup.name))
      .useValue({})
      .compile();

    app = fixture.createNestApplication();
    app.useGlobalPipes(
      // As in main.ts.
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    jwt = app.get(JwtService, { strict: false });
  });

  beforeEach(() => {
    users = {
      admin: { id: 'admin', roles: ['student', 'admin'] },
      sara: {
        id: 'sara',
        email: 'sara@example.com',
        password: 'stored-hash',
        roles: ['student'],
      },
    };
  });

  afterAll(async () => {
    await app?.close();
  });

  // The token always claims admin, to prove the stored roles decide.
  const as = (sub: string) => `Bearer ${jwt.sign({ sub, roles: ['admin'] })}`;
  const add = (id: string, body: object, by = 'admin') =>
    request(app.getHttpServer())
      .post(`/auth/users/${id}/roles`)
      .set('Authorization', as(by))
      .send(body);
  const remove = (id: string, role: string, by = 'admin') =>
    request(app.getHttpServer())
      .delete(`/auth/users/${id}/roles/${role}`)
      .set('Authorization', as(by));

  it('lets an admin give and remove a role', async () => {
    const added = await add('sara', { role: 'club_member' }).expect(200);
    expect(added.body.roles).toEqual(['student', 'club_member']);

    const removed = await remove('sara', 'club_member').expect(200);
    expect(removed.body.roles).toEqual(['student']);
  });

  it('rejects callers who are not admins in the database', async () => {
    await request(app.getHttpServer())
      .post('/auth/users/sara/roles')
      .send({ role: 'admin' })
      .expect(401);
    await add('sara', { role: 'admin' }, 'sara').expect(403);
    await remove('admin', 'admin', 'sara').expect(403);
    await add('sara', { role: 'admin' }, 'deleted-user').expect(401);
    expect(users.sara.roles).toEqual(['student']);
  });

  it('lets only admins find a user by email, without the password', async () => {
    const find = (email: string, by = 'admin') =>
      request(app.getHttpServer())
        .get('/auth/users')
        .query({ email })
        .set('Authorization', as(by));

    const found = await find('sara@example.com').expect(200);
    expect(found.body).toEqual({
      id: 'sara',
      email: 'sara@example.com',
      roles: ['student'],
    });
    await find('nobody@example.com').expect(404);
    await find('not-an-email').expect(400);
    await find('sara@example.com', 'sara').expect(403);
  });

  it('lets only admins look users up by ID, in the order asked', async () => {
    const karim = '6b236692e44780739e142b89';
    const omar = '6b23669ce44780739e142b8d';
    const gone = '6b23669ce44780739e142b99';
    users[karim] = {
      id: karim,
      email: 'karim@example.com',
      password: 'hash',
      roles: ['restaurant_staff'],
    };
    users[omar] = { id: omar, email: 'omar@example.com', roles: ['student'] };
    const lookup = (ids: string, by = 'admin') =>
      request(app.getHttpServer())
        .get('/auth/users/lookup')
        .query({ ids })
        .set('Authorization', as(by));

    const found = await lookup(`${omar},${gone}, ${karim}`).expect(200);
    expect(found.body).toEqual([
      { id: omar, email: 'omar@example.com', roles: ['student'] },
      { id: karim, email: 'karim@example.com', roles: ['restaurant_staff'] },
    ]);
    await lookup('not-an-id').expect(400);
    await lookup('').expect(400);
    await lookup(
      Array.from(
        { length: 51 },
        (_, i) => gone.slice(0, -2) + String(i).padStart(2, '0'),
      ).join(','),
    ).expect(400);
    await lookup(omar, 'sara').expect(403);
  });

  it('rejects unknown roles and users', async () => {
    await add('sara', { role: 'king' }).expect(400);
    await remove('sara', 'king').expect(400);
    await add('nobody', { role: 'student' }).expect(404);
    await remove('nobody', 'student').expect(404);
  });

  it("protects the admin's own role and a user's only role", async () => {
    await remove('admin', 'admin').expect(403);
    await remove('sara', 'student').expect(409);
  });
});
