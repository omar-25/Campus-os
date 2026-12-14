import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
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

describe('Help Hub moderation', () => {
  const owner = { sub: 'ST001', roles: ['student'] };
  const author = { sub: 'ST002', roles: ['student'] };
  const other = { sub: 'ST003', roles: ['student'] };
  const admin = { sub: 'ADMIN001', roles: ['admin'] };
  const timestamp = new Date('2026-01-01T09:00:00Z');
  const makePost = (title: string, authorId: string) => ({
    _id: new Types.ObjectId(),
    title,
    authorId,
    body: 'Campus question',
    category: 'QUESTIONS',
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  const makeReply = (
    postId: Types.ObjectId,
    authorId: string,
    body: string,
  ) => ({
    _id: new Types.ObjectId(),
    postId,
    authorId,
    body,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  const post = makePost('Testmoderation target', owner.sub);
  const unrelated = makePost('Testmoderation unrelated', other.sub);
  const reply = makeReply(post._id, author.sub, 'First reply');
  const sibling = makeReply(post._id, owner.sub, 'Second reply');
  const unrelatedReply = makeReply(
    unrelated._id,
    author.sub,
    'Unrelated reply',
  );
  const postPath = `/help/posts/${post._id}`;
  const replyPath = `/help/replies/${reply._id}`;

  type Store = { posts: (typeof post)[]; replies: (typeof reply)[] };
  type Id = string | Types.ObjectId;
  type User = { sub: string; roles: string[] };
  type Work = (session: Store) => Promise<unknown>;

  let store: Store;
  let app: INestApplication<Server>;
  let jwt: JwtService;

  // Use per-attempt snapshots so the fixture can discard or retry a transaction.
  const transaction = vi.fn(async (work: Work) => {
    for (;;) {
      const before = store;
      const draft = snapshot();
      const result = await work(draft);
      if (store === before) {
        store = draft;
        return result;
      }
    }
  });
  const deletePost = vi.fn(
    ({ _id }: { _id: Id }, { session }: { session: Store }) =>
      query(() => {
        const count = session.posts.length;
        session.posts = session.posts.filter((row) => !sameId(row._id, _id));
        return { deletedCount: count - session.posts.length };
      }),
  );
  const deleteChildren = vi.fn(
    ({ postId }: { postId: Id }, { session }: { session: Store }) =>
      query(() => {
        session.replies = session.replies.filter(
          (row) => !sameId(row.postId, postId),
        );
      }),
  );
  const postModel = {
    findById: vi.fn(
      (id: Id, _projection?: string, options?: { session: Store }) =>
        query(
          () =>
            (options?.session ?? store).posts.find((row) =>
              sameId(row._id, id),
            ) ?? null,
        ),
    ),
    exists: ({ _id }: { _id: Id }) =>
      query(() => store.posts.find((row) => sameId(row._id, _id)) ?? null),
    findOneAndUpdate: (
      { _id }: { _id: Id },
      _update: object,
      { session }: { session: Store },
    ) => query(() => session.posts.find((row) => sameId(row._id, _id)) ?? null),
    find: () => ({ sort: () => query(() => store.posts) }),
    deleteOne: deletePost,
  };
  const replyModel = {
    findById: vi.fn((id: Id) =>
      query(() => store.replies.find((row) => sameId(row._id, id)) ?? null),
    ),
    find: ({ postId }: { postId: Id }) => ({
      sort: () =>
        query(() => store.replies.filter((row) => sameId(row.postId, postId))),
    }),
    create: async (
      [values]: Pick<typeof reply, 'postId' | 'authorId' | 'body'>[],
      { session }: { session: Store },
    ) => {
      const row = makeReply(values.postId, values.authorId, values.body);
      session.replies.push(row);
      return [row];
    },
    deleteMany: deleteChildren,
    deleteOne: vi.fn(({ _id, authorId }: { _id: Id; authorId: string }) =>
      query(() => {
        const count = store.replies.length;
        store.replies = store.replies.filter(
          (row) => !sameId(row._id, _id) || row.authorId !== authorId,
        );
        return { deletedCount: count - store.replies.length };
      }),
    ),
  };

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
      .useValue(postModel)
      .overrideProvider(getModelToken(Reply.name))
      .useValue(replyModel)
      .overrideProvider(ReplyNotifier)
      .useValue({ notify: vi.fn().mockResolvedValue('unavailable') })
      .compile();

    app = fixture.createNestApplication({ logger: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    jwt = app.get(JwtService, { strict: false });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    store = {
      posts: [post, unrelated],
      replies: [reply, sibling, unrelatedReply],
    };
  });

  afterAll(async () => {
    await app?.close();
  });

  it('deletes an owned post and its replies in one transaction', async () => {
    await remove(postPath, owner).expect(200, {
      success: true,
      postId: String(post._id),
    });
    const session = deletePost.mock.calls[0][1].session;
    expect(postModel.findById).toHaveBeenCalledExactlyOnceWith(
      String(post._id),
      'authorId',
      { session },
    );
    expect(deleteChildren).toHaveBeenCalledExactlyOnceWith(
      { postId: post._id },
      { session },
    );
    expect(transaction).toHaveBeenCalledOnce();
    expect(store.posts).toEqual([unrelated]);
    expect(store.replies).toEqual([unrelatedReply]);

    for (const path of ['/help/posts', '/help/posts/search?q=Testmoderation']) {
      const response = await api()
        .get(path)
        .set('Authorization', auth(other))
        .expect(200);
      expect(response.body.map(({ _id }: { _id: string }) => _id)).toEqual([
        String(unrelated._id),
      ]);
    }
    await api().get(postPath).set('Authorization', auth(owner)).expect(404);
    await api()
      .get(postPath + '/replies')
      .set('Authorization', auth(owner))
      .expect(404);
  });

  it('allows an administrator to delete another user’s post', async () => {
    await remove(postPath, admin).expect(200, {
      success: true,
      postId: String(post._id),
    });
    expect(store.posts).toEqual([unrelated]);
    expect(store.replies).toEqual([unrelatedReply]);
  });

  it('rejects a different student even if the request body claims ownership or admin privileges', async () => {
    await remove(postPath, other)
      .send({ authorId: owner.sub, role: 'admin' })
      .expect(403);
    expect(deletePost).not.toHaveBeenCalled();
    expect(deleteChildren).not.toHaveBeenCalled();
  });

  it('rejects unsupported roles even if the JWT subject owns the content', async () => {
    await remove(postPath, { ...owner, roles: ['teacher'] }).expect(403);
    await remove(replyPath, { ...author, roles: ['teacher'] }).expect(403);
    expect(deletePost).not.toHaveBeenCalled();
    expect(replyModel.deleteOne).not.toHaveBeenCalled();
  });

  it.each(['missing', 'invalid', 'expired'])(
    'rejects a %s JWT for both deletion routes',
    async (kind) => {
      for (const path of [postPath, replyPath]) {
        const endpoint = api().delete(path);
        if (kind !== 'missing')
          endpoint.set(
            'Authorization',
            kind === 'expired' ? auth(owner, -1) : 'Bearer invalid',
          );
        await endpoint.expect(401);
      }
      expect(transaction).not.toHaveBeenCalled();
      expect(replyModel.findById).not.toHaveBeenCalled();
    },
  );

  it.each(['posts', 'replies'])(
    'returns 400 for a malformed %s ID',
    async (resource) => {
      await remove(`/help/${resource}/invalid`, owner).expect(400);
      expect(transaction).not.toHaveBeenCalled();
      expect(replyModel.findById).not.toHaveBeenCalled();
    },
  );

  it.each(['posts', 'replies'])(
    'returns 404 for a nonexistent %s ID',
    async (resource) => {
      await remove(`/${resource}/${new Types.ObjectId()}`, admin).expect(404);
      expect(deletePost).not.toHaveBeenCalled();
      expect(replyModel.deleteOne).not.toHaveBeenCalled();
    },
  );

  it('returns a failure and preserves the parent and replies when the transaction aborts', async () => {
    let attemptedWrites: Store | undefined;
    transaction.mockImplementationOnce(async (work) => {
      const draft = snapshot();
      await work(draft);
      attemptedWrites = draft;
      throw new Error('Test commit failure');
    });

    await remove(postPath, owner).expect(500);
    expect(attemptedWrites).toEqual({
      posts: [unrelated],
      replies: [unrelatedReply],
    });
    expect(store.posts).toEqual([post, unrelated]);
    expect(store.replies).toEqual([reply, sibling, unrelatedReply]);
  });

  it.each([
    ['owner', author],
    ['administrator', admin],
  ])('allows the %s to delete only the target reply', async (_actor, user) => {
    await remove(replyPath, user).expect(200, {
      success: true,
      replyId: String(reply._id),
    });
    const response = await api()
      .get(postPath + '/replies')
      .set('Authorization', auth(owner))
      .expect(200);
    expect(response.body.map(({ _id }: { _id: string }) => _id)).toEqual([
      String(sibling._id),
    ]);
    expect(store.posts).toEqual([post, unrelated]);
    expect(store.replies).toEqual([sibling, unrelatedReply]);
  });

  it('rejects an unrelated student and the parent post owner when deleting another student’s reply', async () => {
    for (const user of [other, owner])
      await remove(replyPath, user).expect(403);
    expect(replyModel.deleteOne).not.toHaveBeenCalled();
  });

  it.each([
    ['post', postPath, owner],
    ['reply', replyPath, author],
  ])(
    'returns one successful %s delete during concurrent attempts',
    async (_resource, path, user) => {
      const results = await Promise.all([
        remove(path, user),
        remove(path, admin),
      ]);
      expect(results.map(({ status }) => status).sort()).toEqual([200, 404]);
      await remove(path, user).expect(404);
    },
  );

  it('keeps no replies when reply creation races with post deletion', async () => {
    const [removed, created] = await Promise.all([
      remove(postPath, owner),
      api()
        .post(postPath + '/replies')
        .set('Authorization', auth(author))
        .send({ body: 'Concurrent reply' }),
    ]);

    expect(removed.status).toBe(200);
    expect([201, 404]).toContain(created.status);
    expect(store.posts).toEqual([unrelated]);
    expect(store.replies).toEqual([unrelatedReply]);
  });

  function snapshot(): Store {
    return { posts: [...store.posts], replies: [...store.replies] };
  }

  function query<T>(operation: () => T) {
    return { exec: async () => operation() };
  }

  function sameId(left: Id, right: Id) {
    return String(left) === String(right);
  }

  function auth(user: User, expiresIn = 60) {
    return `Bearer ${jwt.sign(user, { expiresIn })}`;
  }

  function api() {
    return request(app.getHttpServer());
  }

  function remove(path: string, user: User) {
    return api().delete(path).set('Authorization', auth(user));
  }
});
