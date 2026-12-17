import type { Server } from 'node:http';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuthModule } from '../src/auth/auth.module.js';
import { MAIL_SENDER, type MailMessage } from '../src/mail/mail-sender.js';
import {
  PendingSignupRepository,
  type NewPendingSignup,
} from '../src/signup/pending-signup.repository.js';
import { PendingSignup } from '../src/signup/pending-signup.schema.js';
import { UsersRepository } from '../src/users/user.repositoy.js';
import { User } from '../src/users/users.schema.js';
import { PasswordReset } from '../src/password/password-reset.schema.js';

describe('Signup with an email code (e2e)', () => {
  let app: INestApplication<Server>;
  let pending: (PendingSignup & { attempts: number })[];
  let users: { id: string; name: string; email: string; password: string; roles: string[] }[];
  let sent: { to: string; code: string }[];
  let mailDown: boolean;

  const pendingRepository = {
    create: async (data: NewPendingSignup) => {
      const row = { ...data, attempts: 0, createdAt: new Date() };
      pending.push(row);
      return row;
    },
    findBySignupId: async (id: string) =>
      pending.find((p) => p.signupId === id) ?? null,
    lastSentTo: async (email: string) =>
      pending
        .filter((p) => p.email === email)
        .map((p) => p.sentAt)
        .sort((a, b) => b.getTime() - a.getTime())[0] ?? null,
    addAttempt: async (id: string) => {
      const row = pending.find((p) => p.signupId === id)!;
      return ++row.attempts;
    },
    replaceCode: async (id: string, code: Partial<PendingSignup>) => {
      Object.assign(pending.find((p) => p.signupId === id)!, code, { attempts: 0 });
    },
    deleteBySignupId: async (id: string) => {
      pending = pending.filter((p) => p.signupId !== id);
    },
    deleteAllFor: async (email: string) => {
      pending = pending.filter((p) => p.email !== email);
    },
  };

  const usersRepository = {
    findByEmail: async (email: string) =>
      users.find((u) => u.email === email.trim().toLowerCase()) ?? null,
    create: async (data: { name: string; email: string; password: string }) => {
      const user = { id: `u${users.length + 1}`, roles: ['student'], ...data };
      users.push(user);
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
      .useValue(usersRepository)
      .overrideProvider(PendingSignupRepository)
      .useValue(pendingRepository)
      .overrideProvider(MAIL_SENDER)
      .useValue({
        send: async ({ to, text }: MailMessage) => {
          if (mailDown) throw new Error('Mailjet refused the email (401)');
          sent.push({ to: to.email, code: /code is (\d{6})/.exec(text)![1] });
        },
      })
      .overrideProvider(getModelToken(User.name))
      .useValue({})
      .overrideProvider(getModelToken(PasswordReset.name))
      .useValue({})
      .overrideProvider(getModelToken(PendingSignup.name))
      .useValue({})
      .compile();

    app = fixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }),
    );
    await app.init();
  });

  beforeEach(() => {
    pending = [];
    users = [];
    sent = [];
    mailDown = false;
  });

  afterAll(async () => {
    await app?.close();
  });

  const http = () => request(app.getHttpServer());
  const sara = { name: 'Sara Ali', email: 'Sara@cu.edu.eg', password: 'password123' };

  async function start() {
    const res = await http().post('/auth/signup').send(sara).expect(202);
    return res.body as { signupId: string; email: string };
  }

  it('creates the account only after the emailed code is entered', async () => {
    const { signupId, email } = await start();
    expect(email).toBe('sara@cu.edu.eg');
    expect(users).toHaveLength(0);
    expect(sent).toEqual([{ to: 'sara@cu.edu.eg', code: expect.stringMatching(/^\d{6}$/) }]);
    expect(JSON.stringify(pending)).not.toContain(sent[0].code);
    expect(JSON.stringify(pending)).not.toContain('password123');

    const res = await http()
      .post('/auth/signup/verify')
      .send({ signupId, code: sent[0].code })
      .expect(201);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ email: 'sara@cu.edu.eg', roles: ['student'] });
    expect(users).toHaveLength(1);
    expect(pending).toHaveLength(0);
  });

  it('rejects a wrong code and locks after 5 tries', async () => {
    const { signupId } = await start();
    const wrong = sent[0].code === '000000' ? '111111' : '000000';
    const first = await http().post('/auth/signup/verify').send({ signupId, code: wrong }).expect(400);
    expect(first.body.message).toMatch(/4 tries left/);
    for (let i = 0; i < 4; i++) {
      await http().post('/auth/signup/verify').send({ signupId, code: wrong });
    }
    await http()
      .post('/auth/signup/verify')
      .send({ signupId, code: sent[0].code })
      .expect(429);
    expect(users).toHaveLength(0);
  });

  it('refuses an expired code', async () => {
    const { signupId } = await start();
    pending[0].codeExpiresAt = new Date(Date.now() - 1000);
    await http().post('/auth/signup/verify').send({ signupId, code: sent[0].code }).expect(410);
  });

  it('rate-limits resends, and a new code replaces the old one', async () => {
    const { signupId } = await start();
    const limited = await http().post('/auth/signup/resend').send({ signupId }).expect(429);
    expect(limited.body).toMatchObject({
      message: 'We just sent a code to this email.',
      retryAfter: expect.any(Number),
    });
    expect(limited.body.retryAfter).toBeGreaterThan(55);
    expect(limited.body.retryAfter).toBeLessThanOrEqual(60);

    pending[0].sentAt = new Date(Date.now() - 61_000);
    await http().post('/auth/signup/resend').send({ signupId }).expect(200);
    expect(sent).toHaveLength(2);
    if (sent[0].code !== sent[1].code) {
      await http().post('/auth/signup/verify').send({ signupId, code: sent[0].code }).expect(400);
    }
    await http().post('/auth/signup/verify').send({ signupId, code: sent[1].code }).expect(201);
  });

  it('rejects taken and non-university emails before sending anything', async () => {
    users.push({ id: 'u1', name: 'Sara', email: 'sara@cu.edu.eg', password: 'x', roles: ['student'] });
    await http().post('/auth/signup').send(sara).expect(409);
    await http().post('/auth/signup').send({ ...sara, email: 'sara@gmail.com' }).expect(400);
    expect(sent).toHaveLength(0);
  });

  it('a failed email leaves no signup behind, so trying again works at once', async () => {
    mailDown = true;
    const res = await http().post('/auth/signup').send(sara).expect(503);
    expect(res.body.message).toMatch(/couldn't send the code email/);
    expect(pending).toHaveLength(0);

    mailDown = false;
    await start();
    expect(sent).toHaveLength(1);
  });

  it('a failed resend keeps the old code working', async () => {
    const { signupId } = await start();
    pending[0].sentAt = new Date(Date.now() - 61_000);
    mailDown = true;
    await http().post('/auth/signup/resend').send({ signupId }).expect(503);

    mailDown = false;
    await http().post('/auth/signup/verify').send({ signupId, code: sent[0].code }).expect(201);
  });

  it('does not accept an unknown signup id', async () => {
    await http().post('/auth/signup/verify').send({ signupId: 'nope', code: '123456' }).expect(404);
  });
});
