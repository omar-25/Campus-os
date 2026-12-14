import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import { Logger } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { ReplyNotifier } from '../src/notifications/reply-notifier.js';
import { Post } from '../src/posts/schemas/post.schema.js';
import { Reply } from '../src/replies/schemas/reply.schema.js';

describe('Help Hub replies', () => {
  const student = { sub: 'ST002', roles: ['student'] };
  const admin = { sub: 'ADMIN001', roles: ['admin'] };
  const parent = { _id: new Types.ObjectId(), authorId: 'ST001' };
  const body = 'I found your calculator near the library.';
  const reply = {
    _id: new Types.ObjectId(),
    postId: parent._id,
    authorId: student.sub,
    body,
    createdAt: new Date('2026-01-01T09:00:00Z'),
    updatedAt: new Date('2026-01-01T09:00:00Z'),
  };
  const repliesPath = `/help/posts/${parent._id}/replies`;
  const session = {};
  const transaction = vi.fn();
  const lockParent = vi.fn();
  const parentExists = vi.fn();
  const insertReply = vi.fn();
  const findReplies = vi.fn();
  const sortReplies = vi.fn();
  const notify = vi.fn();

  let app: INestApplication<Server>;
  let jwt: JwtService;

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService({
          MONGODB_URI: 'mongodb://127.0.0.1:1/help_hub_db',
          JWT_SECRET: randomBytes(32).toString('hex'),
          FRONTEND_URL: 'http://localhost:3000',
        }),
      )
      .overrideProvider(getConnectionToken())
      .useValue({ transaction, close: vi.fn() })
      .overrideProvider(getModelToken(Post.name))
      .useValue({ findOneAndUpdate: lockParent, exists: parentExists })
      .overrideProvider(getModelToken(Reply.name))
      .useValue({ create: insertReply, find: findReplies })
      .overrideProvider(ReplyNotifier)
      .useValue({ notify })
      .compile();

    app = fixture.createNestApplication({ logger: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    jwt = app.get(JwtService, { strict: false });
  });

  beforeEach(() => {
    transaction.mockReset().mockImplementation((run) => run(session));
    lockParent.mockReset().mockReturnValue({ exec: async () => parent });
    parentExists.mockReset().mockReturnValue({ exec: async () => parent });
    insertReply.mockReset().mockResolvedValue([reply]);
    sortReplies.mockReset().mockReturnValue({ exec: async () => [] });
    findReplies.mockReset().mockReturnValue({ sort: sortReplies });
    notify.mockReset().mockResolvedValue('delivered');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('locks the parent and inserts the trimmed reply in one transaction', async () => {
    const response = await postReply(`  ${body}  `).expect(201);

    expect(response.body).toEqual(JSON.parse(JSON.stringify(reply)));
    expect(lockParent).toHaveBeenCalledExactlyOnceWith(
      { _id: String(parent._id) },
      { $inc: { __v: 1 } },
      { session, timestamps: false, projection: { authorId: 1 } },
    );
    expect(insertReply).toHaveBeenCalledExactlyOnceWith(
      [{ postId: parent._id, authorId: student.sub, body }],
      { session },
    );
    expect(notify).toHaveBeenCalledExactlyOnceWith({
      type: 'help-hub.reply.created',
      recipientId: parent.authorId,
      actorId: student.sub,
      postId: String(parent._id),
      replyId: String(reply._id),
    });
  });

  it('sends one notification for the committed reply after a transaction callback retry', async () => {
    transaction.mockImplementationOnce(async (run) => {
      await run(session);
      expect(notify).not.toHaveBeenCalled();
      const committed = await run(session);
      expect(notify).not.toHaveBeenCalled();
      return committed;
    });
    insertReply.mockResolvedValueOnce([
      { ...reply, _id: new Types.ObjectId() },
    ]);

    await postReply(body).expect(201);

    expect(insertReply).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ replyId: String(reply._id) }),
    );
  });

  it('creates a self-reply without notifying its author', async () => {
    lockParent.mockReturnValue({
      exec: async () => ({ ...parent, authorId: student.sub }),
    });

    await postReply(body).expect(201);
    expect(insertReply).toHaveBeenCalledOnce();
    expect(notify).not.toHaveBeenCalled();
  });

  it.each(['unavailable', 'failed'])(
    'returns 201 when notification delivery is %s',
    async (outcome) => {
      if (outcome === 'unavailable')
        notify.mockResolvedValueOnce('unavailable');
      else notify.mockRejectedValueOnce(new Error('Test delivery failure'));
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => {});

      try {
        const response = await postReply(body).expect(201);
        expect(response.body).toEqual(JSON.parse(JSON.stringify(reply)));
        expect(notify).toHaveBeenCalledOnce();
        expect(warn).toHaveBeenCalledWith(
          `Notification delivery ${outcome} for reply ${reply._id}`,
        );
      } finally {
        warn.mockRestore();
      }
    },
  );

  it('does not notify if the transaction aborts after the insert callback', async () => {
    transaction.mockImplementationOnce(async (run) => {
      await run(session);
      throw new Error('Test commit failure');
    });

    await postReply(body).expect(500);
    expect(insertReply).toHaveBeenCalledOnce();
    expect(notify).not.toHaveBeenCalled();
  });

  it.each([
    ['missing body', {}, 'body'],
    ['empty body', { body: '' }, 'body'],
    ['blank body', { body: ' \n ' }, 'body'],
    ['non-string body', { body: 42 }, 'body'],
    ['body above 2000 characters', { body: 'x'.repeat(2001) }, 'body'],
    [
      'spoofed author',
      { body, authorId: 'ST003' },
      'property authorId should not exist',
    ],
    [
      'unexpected field',
      { body, postId: 'different' },
      'property postId should not exist',
    ],
  ])(
    'rejects %s before entering a transaction',
    async (_case, input, errorText) => {
      const response = await api()
        .post(repliesPath)
        .set('Authorization', auth(student))
        .send(input)
        .expect(400);

      expect(response.body.message).toEqual(
        expect.arrayContaining([expect.stringContaining(errorText)]),
      );
      expect(transaction).not.toHaveBeenCalled();
      expect(notify).not.toHaveBeenCalled();
    },
  );

  it.each(['missing', 'invalid', 'expired'])(
    'rejects a %s JWT on both reply routes',
    async (kind) => {
      const token = kind === 'expired' ? auth(student, -1) : 'Bearer invalid';
      for (const endpoint of [
        api().post(repliesPath).send({ body }),
        api().get(repliesPath),
      ]) {
        if (kind !== 'missing') endpoint.set('Authorization', token);
        await endpoint.expect(401);
      }
      expect(transaction).not.toHaveBeenCalled();
      expect(parentExists).not.toHaveBeenCalled();
    },
  );

  it('rejects a non-student reply before DTO validation', async () => {
    await api()
      .post(repliesPath)
      .set('Authorization', auth(admin))
      .send({})
      .expect(403);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects malformed post IDs without querying either collection', async () => {
    const path = '/help/posts/invalid/replies';
    await api()
      .post(path)
      .set('Authorization', auth(student))
      .send({ body })
      .expect(400);
    await api().get(path).set('Authorization', auth(student)).expect(400);
    expect(transaction).not.toHaveBeenCalled();
    expect(parentExists).not.toHaveBeenCalled();
  });

  it('returns 404 for a missing parent and neither inserts nor sends a notification', async () => {
    lockParent.mockReturnValueOnce({ exec: async () => null });
    parentExists.mockReturnValueOnce({ exec: async () => null });

    await postReply(body).expect(404);
    await api()
      .get(repliesPath)
      .set('Authorization', auth(student))
      .expect(404);
    expect(insertReply).not.toHaveBeenCalled();
    expect(findReplies).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('returns an empty list to an authenticated reader for a post with no replies', async () => {
    await api()
      .get(repliesPath)
      .set('Authorization', auth(admin))
      .expect(200, []);
  });

  it('filters to the requested post and sorts by timestamp then ObjectId ascending', async () => {
    const second = { ...reply, _id: new Types.ObjectId(), authorId: 'ST003' };
    sortReplies.mockReturnValueOnce({ exec: async () => [reply, second] });

    const response = await api()
      .get(repliesPath)
      .set('Authorization', auth(admin))
      .expect(200);

    expect(parentExists).toHaveBeenCalledExactlyOnceWith({
      _id: String(parent._id),
    });
    expect(findReplies).toHaveBeenCalledExactlyOnceWith({ postId: parent._id });
    expect(sortReplies).toHaveBeenCalledExactlyOnceWith({
      createdAt: 1,
      _id: 1,
    });
    expect(response.body).toEqual(JSON.parse(JSON.stringify([reply, second])));
  });

  function auth(user: { sub: string; roles: string[] }, expiresIn = 60) {
    return `Bearer ${jwt.sign(user, { expiresIn })}`;
  }

  function api() {
    return request(app.getHttpServer());
  }

  function postReply(body: string) {
    return api()
      .post(repliesPath)
      .set('Authorization', auth(student))
      .send({ body });
  }
});
