import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Type } from 'class-transformer';
import { IsInt } from 'class-validator';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { AuthModule } from '../src/auth/auth.module.js';
import { JwtGuard } from '../src/auth/jwt.guard.js';
import type { AuthenticatedUser } from '../src/auth/jwt.guard.js';
import { configureApp } from '../src/configure-app.js';
import { Post as PostModel } from '../src/posts/schemas/post.schema.js';
import { Reply } from '../src/replies/schemas/reply.schema.js';

class ProbeDto {
  @Type(() => Number)
  @IsInt()
  count: number;
}

@Controller('_test/auth')
@UseGuards(JwtGuard)
class AuthProbeController {
  @Post()
  @HttpCode(200)
  check(@Req() req: { user: AuthenticatedUser }, @Body() dto: ProbeDto) {
    return { user: req.user, count: dto.count };
  }
}

describe('Help Hub application', () => {
  const frontend = 'http://localhost:3000';
  const student = { sub: 'ST001', roles: ['student'] };
  const authPath = '/help/_test/auth';
  let app: INestApplication<Server>;
  let jwt: JwtService;

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      imports: [AppModule, AuthModule],
      controllers: [AuthProbeController],
    })
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService({
          MONGODB_URI: 'mongodb://127.0.0.1:1/help_hub_db',
          JWT_SECRET: randomBytes(32).toString('hex'),
          FRONTEND_URL: frontend,
        }),
      )
      .overrideProvider(getConnectionToken())
      .useValue({ close: vi.fn() })
      .overrideProvider(getModelToken(PostModel.name))
      .useValue({})
      .overrideProvider(getModelToken(Reply.name))
      .useValue({})
      .compile();

    app = fixture.createNestApplication({ logger: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    jwt = app.get(JwtService);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('returns the public service status', async () => {
    await request(app.getHttpServer())
      .get('/help')
      .expect(200, 'Campus OS Help Hub');
  });

  it('uses the configured frontend origin for CORS preflight', async () => {
    await request(app.getHttpServer())
      .options(authPath)
      .set('Origin', frontend)
      .set('Access-Control-Request-Method', 'POST')
      .expect('Access-Control-Allow-Origin', frontend)
      .expect('Access-Control-Allow-Credentials', 'true')
      .expect(204);
  });

  it('returns 401 when the protected route has no bearer token', async () => {
    await request(app.getHttpServer())
      .post(authPath)
      .send({ count: 3 })
      .expect(401, {
        statusCode: 401,
        message: 'Bearer token is required',
        error: 'Unauthorized',
      });
  });

  it('returns 401 when the guard receives an expired token', async () => {
    const token = jwt.sign(student, { expiresIn: -1 });

    await request(app.getHttpServer())
      .post(authPath)
      .set('Authorization', `Bearer ${token}`)
      .send({ count: 3 })
      .expect(401);
  });

  it('attaches the verified user and transforms the validated body', async () => {
    const token = jwt.sign(student, { expiresIn: 60 });

    await request(app.getHttpServer())
      .post(authPath)
      .set('Authorization', `Bearer ${token}`)
      .send({ count: '3' })
      .expect(200, { user: student, count: 3 });
  });

  it('rejects properties outside the DTO whitelist', async () => {
    const token = jwt.sign(student, { expiresIn: 60 });

    await request(app.getHttpServer())
      .post(authPath)
      .set('Authorization', `Bearer ${token}`)
      .send({ count: 3, role: 'admin' })
      .expect(400)
      .expect(({ body }) => {
        expect(body.message).toContain('property role should not exist');
      });
  });
});
