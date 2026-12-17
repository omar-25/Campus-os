import type { Server } from 'node:http';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { AuthModule } from '../src/auth/auth.module.js';
import { MAIL_SENDER, type MailMessage } from '../src/mail/mail-sender.js';
import {
  PasswordResetRepository,
  type NewPasswordReset,
} from '../src/password/password-reset.repository.js';
import { PasswordReset } from '../src/password/password-reset.schema.js';
import { PendingSignup } from '../src/signup/pending-signup.schema.js';
import { UsersRepository } from '../src/users/user.repositoy.js';
import { User } from '../src/users/users.schema.js';

type Row = NewPasswordReset & {
  attempts: number;
  tokenHash?: string;
  tokenExpiresAt?: Date;
};

describe('Password reset with an email code (e2e)', () => {
  let app: INestApplication<Server>;
  let jwt: JwtService;
  let resets: Row[];
  let sara: { id: string; name: string; email: string; password: string; roles: string[] };
  let sent: { to: string; code: string; text: string }[];
  let mailDown: boolean;

  const resetRepository = {
    create: async (data: NewPasswordReset) => {
      const row = { ...data, attempts: 0 };
      resets.push(row);
      return row;
    },
    findByResetId: async (id: string) => resets.find((r) => r.resetId === id) ?? null,
    findByTokenHash: async (hash: string) => resets.find((r) => r.tokenHash === hash) ?? null,
    lastSentTo: async (email: string) =>
      resets
        .filter((r) => r.email === email)
        .map((r) => r.sentAt)
        .sort((a, b) => b.getTime() - a.getTime())[0] ?? null,
    addAttempt: async (id: string) => ++resets.find((r) => r.resetId === id)!.attempts,
    replaceCode: async (id: string, code: Partial<Row>) => {
      Object.assign(resets.find((r) => r.resetId === id)!, code, { attempts: 0 });
    },
    setToken: async (id: string, tokenHash: string, tokenExpiresAt: Date) => {
      Object.assign(resets.find((r) => r.resetId === id)!, {
        tokenHash,
        tokenExpiresAt,
        codeExpiresAt: new Date(0),
      });
    },
    deleteByResetId: async (id: string) => {
      resets = resets.filter((r) => r.resetId !== id);
    },
    deleteAllForUser: async (userId: string) => {
      resets = resets.filter((r) => r.userId !== userId);
    },
  };

  const usersRepository = {
    findByEmail: async (email: string) =>
      email.trim().toLowerCase() === sara.email ? sara : null,
    findById: async (id: string) => (id === sara.id ? sara : null),
    update: async (id: string, data: { password?: string }) => {
      if (id !== sara.id) return null;
      Object.assign(sara, data);
      return sara;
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
      .overrideProvider(PasswordResetRepository)
      .useValue(resetRepository)
      .overrideProvider(MAIL_SENDER)
      .useValue({
        send: async ({ to, text }: MailMessage) => {
          if (mailDown) throw new Error('provider refused');
          sent.push({ to: to.email, code: /code is (\d{6})/.exec(text)![1], text });
        },
      })
      .overrideProvider(getModelToken(User.name))
      .useValue({})
      .overrideProvider(getModelToken(PendingSignup.name))
      .useValue({})
      .overrideProvider(getModelToken(PasswordReset.name))
      .useValue({})
      .compile();

    app = fixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
    jwt = app.get(JwtService, { strict: false });
  });

  beforeEach(async () => {
    resets = [];
    sent = [];
    mailDown = false;
    sara = {
      id: 'u1',
      name: 'Sara Ali',
      email: 'sara@cu.edu.eg',
      password: await bcrypt.hash('old-password', 4),
      roles: ['student'],
    };
  });

  afterAll(async () => {
    await app?.close();
  });

  const http = () => request(app.getHttpServer());

  async function forgot() {
    const res = await http()
      .post('/auth/password/forgot')
      .send({ email: 'Sara@cu.edu.eg' })
      .expect(202);
    return res.body as { resetId: string; email: string };
  }

  async function verified() {
    const { resetId } = await forgot();
    const res = await http()
      .post('/auth/password/verify')
      .send({ resetId, code: sent[0].code })
      .expect(200);
    return { resetId, resetToken: res.body.resetToken as string };
  }

  it('emails a code, then sets the new password and signs in', async () => {
    const { resetId, email } = await forgot();
    expect(email).toBe('sara@cu.edu.eg');
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toMatch(/choose a new password/);

    const { body } = await http()
      .post('/auth/password/verify')
      .send({ resetId, code: sent[0].code })
      .expect(200);
    const res = await http()
      .post('/auth/password/reset')
      .send({ resetToken: body.resetToken, password: 'new-password' })
      .expect(200);

    expect(jwt.verify(res.body.accessToken)).toMatchObject({ sub: 'u1' });
    expect(res.body.user).toMatchObject({ email: 'sara@cu.edu.eg' });
    expect(await bcrypt.compare('new-password', sara.password)).toBe(true);
    await http()
      .post('/auth/login')
      .send({ email: 'sara@cu.edu.eg', password: 'new-password' })
      .expect(200);
    await http()
      .post('/auth/login')
      .send({ email: 'sara@cu.edu.eg', password: 'old-password' })
      .expect(401);
    expect(resets).toHaveLength(0);
  });

  it('a token works once, and the code cannot be used again', async () => {
    const { resetId, resetToken } = await verified();
    await http()
      .post('/auth/password/verify')
      .send({ resetId, code: sent[0].code })
      .expect(410);

    await http().post('/auth/password/reset').send({ resetToken, password: 'new-password' }).expect(200);
    await http()
      .post('/auth/password/reset')
      .send({ resetToken, password: 'another-one' })
      .expect(410);
  });

  it('refuses an expired token', async () => {
    const { resetToken } = await verified();
    resets[0].tokenExpiresAt = new Date(Date.now() - 1000);
    await http().post('/auth/password/reset').send({ resetToken, password: 'new-password' }).expect(410);
    expect(await bcrypt.compare('old-password', sara.password)).toBe(true);
  });

  it('a wrong code counts against the 5 tries', async () => {
    const { resetId } = await forgot();
    const wrong = sent[0].code === '000000' ? '111111' : '000000';
    const res = await http().post('/auth/password/verify').send({ resetId, code: wrong }).expect(400);
    expect(res.body.message).toMatch(/4 tries left/);
  });

  it('says when no account uses the email, without sending anything', async () => {
    const res = await http()
      .post('/auth/password/forgot')
      .send({ email: 'nobody@cu.edu.eg' })
      .expect(404);
    expect(res.body.message).toBe('No account uses this email.');
    expect(sent).toHaveLength(0);
  });

  it('rate-limits codes with a countdown, and a failed email leaves nothing behind', async () => {
    const { resetId } = await forgot();
    const limited = await http().post('/auth/password/resend').send({ resetId }).expect(429);
    expect(limited.body.retryAfter).toBeGreaterThan(55);

    resets = [];
    mailDown = true;
    await http().post('/auth/password/forgot').send({ email: 'sara@cu.edu.eg' }).expect(503);
    expect(resets).toHaveLength(0);
  });

  it('rejects a short new password', async () => {
    const { resetToken } = await verified();
    await http().post('/auth/password/reset').send({ resetToken, password: 'short' }).expect(400);
  });
});
