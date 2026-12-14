import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Mongoose, Types } from 'mongoose';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { Reply } from '../src/replies/schemas/reply.schema.js';
import {
  Post,
  PostCategory,
  PostSchema,
} from '../src/posts/schemas/post.schema.js';

describe('Help Hub posts', () => {
  const student = { sub: 'ST001', roles: ['student'] };
  const validPost = {
    title: 'Lost calculator',
    body: 'I lost my calculator in the university library.',
    category: PostCategory.LOST_AND_FOUND,
  };

  const mongoose = new Mongoose({ autoCreate: false, autoIndex: false });
  const postModel = mongoose.model(Post.name, PostSchema);
  const insertOne = vi.spyOn(postModel.collection, 'insertOne');
  const findOne = vi.spyOn(postModel.collection, 'findOne');
  const find = vi.spyOn(postModel.collection, 'find');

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
      .useValue({ close: vi.fn() })
      .overrideProvider(getModelToken(Post.name))
      .useValue(postModel)
      .overrideProvider(getModelToken(Reply.name))
      .useValue({})
      .compile();

    app = fixture.createNestApplication({ logger: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    jwt = app.get(JwtService, { strict: false });
  });

  beforeEach(() => {
    insertOne.mockReset().mockImplementation(async (doc) => {
      if (!doc._id) throw new Error('Mongoose must generate a post ID');

      return { acknowledged: true, insertedId: doc._id };
    });
    findOne.mockReset().mockResolvedValue(null);
    find.mockReset().mockReturnValue(cursorWith([]));
  });

  afterAll(async () => {
    await app?.close();
    await mongoose.disconnect();
  });

  it.each(Object.values(PostCategory))(
    'creates and stores a %s post with verified authorship',
    async (category) => {
      const result = await api()
        .post('/help/posts')
        .set('Authorization', studentAuth())
        .send({
          ...validPost,
          title: '  Lost calculator  ',
          body: ` ${validPost.body} `,
          category,
        })
        .expect(201);

      expect(result.body).toEqual({
        ...validPost,
        category,
        authorId: student.sub,
        _id: expect.any(String),
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect(insertOne).toHaveBeenCalledTimes(1);
      const stored = insertOne.mock.calls[0][0];
      expect(stored).toMatchObject({
        ...validPost,
        category,
        authorId: student.sub,
      });
      expect(String(stored._id)).toBe(result.body._id);
      expect(stored.createdAt.toISOString()).toBe(result.body.createdAt);
      expect(stored.updatedAt.toISOString()).toBe(result.body.updatedAt);
    },
  );

  it('accepts maximum-length fields with multi-byte characters', async () => {
    const title = '📚'.repeat(150);
    const body = 'é'.repeat(2000);

    await api()
      .post('/help/posts')
      .set('Authorization', studentAuth())
      .send({ ...validPost, title, body })
      .expect(201);
    expect(insertOne.mock.calls[0][0]).toMatchObject({ title, body });
  });

  it.each([
    ['missing title', { title: undefined }, 'title'],
    ['empty title', { title: '' }, 'title'],
    ['whitespace-only title', { title: ' \n ' }, 'title'],
    ['missing body', { body: undefined }, 'body'],
    ['empty body', { body: '' }, 'body'],
    ['whitespace-only body', { body: ' \n ' }, 'body'],
    ['title above 150 characters', { title: 'x'.repeat(151) }, 'title'],
    ['body above 2000 characters', { body: 'x'.repeat(2001) }, 'body'],
    ['invalid category', { category: 'GENERAL' }, 'category'],
    ['missing category', { category: undefined }, 'category'],
    [
      'client-supplied author',
      { authorId: 'ST002' },
      'property authorId should not exist',
    ],
    [
      'unexpected property',
      { extra: 'unexpected' },
      'property extra should not exist',
    ],
  ])(
    'rejects %s before inserting a post',
    async (_label, changes, errorText) => {
      const rejected = await api()
        .post('/help/posts')
        .set('Authorization', studentAuth())
        .send({ ...validPost, ...changes })
        .expect(400);

      expect(rejected.body.message).toEqual(
        expect.arrayContaining([expect.stringContaining(errorText)]),
      );
      expect(insertOne).not.toHaveBeenCalled();
    },
  );

  it.each(['missing', 'invalid', 'expired'])(
    'rejects a %s JWT on every post endpoint',
    async (kind) => {
      const auth =
        kind === 'expired'
          ? `Bearer ${jwt.sign(student, { expiresIn: -1 })}`
          : 'Bearer invalid';
      const postId = new Types.ObjectId();
      const requests = [
        api().post('/help/posts').send(validPost),
        api().get('/help/posts'),
        api().get('/help/posts/search?q=calc'),
        api().get(`/help/posts/${postId}`),
      ];

      for (const endpoint of requests) {
        if (kind !== 'missing') endpoint.set('Authorization', auth);
        await endpoint.expect(401);
      }
      expect(insertOne).not.toHaveBeenCalled();
      expect(find).not.toHaveBeenCalled();
      expect(findOne).not.toHaveBeenCalled();
    },
  );

  it('rejects a non-student post before running DTO validation', async () => {
    await api()
      .post('/help/posts')
      .set('Authorization', adminAuth())
      .send({})
      .expect(403);
    expect(insertOne).not.toHaveBeenCalled();
  });

  it('lets an authenticated administrator browse an empty list', async () => {
    await api().get('/help/posts').set('Authorization', adminAuth()).expect(200, []);
  });

  it('requests newest-first ordering with ObjectId as the tie-breaker', async () => {
    const early = fixturePost(
      '6a0000000000000000000001',
      '2026-01-01T09:00:00Z',
      'ST001',
    );
    const lowerId = fixturePost(
      '6a0000000000000000000002',
      '2026-01-01T10:00:00Z',
      'ST002',
    );
    const higherId = fixturePost(
      '6a0000000000000000000003',
      '2026-01-01T10:00:00Z',
      'ST003',
    );
    find.mockReturnValue(cursorWith([higherId, lowerId, early]));

    const result = await api()
      .get('/help/posts')
      .set('Authorization', studentAuth())
      .expect(200);

    expect(find).toHaveBeenCalledExactlyOnceWith(
      {},
      expect.objectContaining({ sort: { createdAt: -1, _id: -1 } }),
    );
    expect(
      result.body.map(
        ({ _id, authorId }: { _id: string; authorId: string }) => [
          _id,
          authorId,
        ],
      ),
    ).toEqual([
      [String(higherId._id), higherId.authorId],
      [String(lowerId._id), lowerId.authorId],
      [String(early._id), early.authorId],
    ]);
  });

  it('returns an individual post and author to an authenticated reader', async () => {
    const post = fixturePost(
      '6a0000000000000000000001',
      '2026-01-01T09:00:00Z',
      'ST002',
    );
    findOne.mockResolvedValue(post);

    const result = await api()
      .get(`/help/posts/${post._id}`)
      .set('Authorization', adminAuth())
      .expect(200);
    expect(result.body).toMatchObject({
      ...validPost,
      _id: String(post._id),
      authorId: post.authorId,
    });
  });

  it('returns 400 for a malformed ID without querying MongoDB', async () => {
    await api()
      .get('/help/posts/invalid')
      .set('Authorization', studentAuth())
      .expect(400);
    expect(findOne).not.toHaveBeenCalled();
  });

  it('returns 404 for a valid ID that does not exist', async () => {
    const postId = new Types.ObjectId();

    const result = await api()
      .get(`/help/posts/${postId}`)
      .set('Authorization', studentAuth())
      .expect(404);
    expect(result.body.message).toBe('Post not found');
    expect(findOne).toHaveBeenCalledExactlyOnceWith(
      { _id: postId },
      expect.any(Object),
    );
  });

  describe('keyword search', () => {
    it.each(['student', 'admin'])(
      'searches title or body with a case-insensitive substring for a %s',
      async (role) => {
        const titleMatch = {
          ...fixturePost(
            '6a0000000000000000000001',
            '2026-01-01T09:00:00Z',
            'ST001',
          ),
          title: 'Lost CALCULATOR',
          body: 'Missing in the library.',
        };
        const bodyMatch = {
          ...fixturePost(
            '6a0000000000000000000002',
            '2026-01-01T10:00:00Z',
            'ST002',
          ),
          title: 'Study equipment',
          body: 'I need a calculator for the lab.',
        };
        const bothMatch = fixturePost(
          '6a0000000000000000000003',
          '2026-01-01T10:00:00Z',
          'ST003',
        );
        const matches = [bothMatch, bodyMatch, titleMatch];
        find.mockReturnValueOnce(cursorWith(matches));

        const response = await api()
          .get('/help/posts/search')
          .query({ q: '   cAlC   ' })
          .set(
            'Authorization',
            role === 'student' ? studentAuth() : adminAuth(),
          )
          .expect(200);

        expectSearchQuery('cAlC');
        expect(findOne).not.toHaveBeenCalled();
        expect(response.body).toEqual(JSON.parse(JSON.stringify(matches)));
      },
    );

    it('returns an empty array when MongoDB has no matching posts', async () => {
      await api()
        .get('/help/posts/search')
        .query({ q: 'unmatched' })
        .set('Authorization', studentAuth())
        .expect(200, []);
      expectSearchQuery('unmatched');
    });

    it.each([
      [
        String.raw`calc.*? [A](+){2}^$|\f`,
        String.raw`calc\.\*\? \[A\]\(\+\)\{2\}\^\$\|\\f`,
      ],
      ['a\0b', String.raw`a\x00b`],
    ])(
      'treats %j as literal text in the MongoDB pattern',
      async (value, escaped) => {
        await api()
          .get('/help/posts/search')
          .query({ q: value })
          .set('Authorization', studentAuth())
          .expect(200, []);
        expectSearchQuery(escaped);
      },
    );

    it('accepts a 150-character keyword after trimming', async () => {
      const keyword = 'é'.repeat(150);
      await api()
        .get('/help/posts/search')
        .query({ q: ` ${keyword} ` })
        .set('Authorization', studentAuth())
        .expect(200, []);
      expectSearchQuery(keyword);
    });

    it.each([
      ['missing keyword', ''],
      ['empty keyword', '?q='],
      ['whitespace-only keyword', '?q=%20%09%20'],
      ['keyword above 150 characters', '?q=' + 'x'.repeat(151)],
      ['repeated keyword parameters', '?q=calc&q=library'],
      ['an array keyword', '?q%5B%5D=calc'],
      ['an object keyword', '?q%5B%24ne%5D=calc'],
    ])('rejects %s without querying posts', async (_case, query) => {
      await api()
        .get('/help/posts/search' + query)
        .set('Authorization', studentAuth())
        .expect(400);
      expect(find).not.toHaveBeenCalled();
      expect(findOne).not.toHaveBeenCalled();
    });

    function expectSearchQuery(escaped: string) {
      const match = { $regex: escaped, $options: 'i' };
      expect(find).toHaveBeenCalledExactlyOnceWith(
        { $or: [{ title: match }, { body: match }] },
        expect.objectContaining({ sort: { createdAt: -1, _id: -1 } }),
      );
    }
  });

  function api() {
    return request(app.getHttpServer());
  }

  function studentAuth() {
    return `Bearer ${jwt.sign(student, { expiresIn: 60 })}`;
  }

  function adminAuth() {
    return `Bearer ${jwt.sign({ sub: 'ADMIN001', roles: ['admin'] }, { expiresIn: 60 })}`;
  }

  function fixturePost(id: string, timestamp: string, authorId: string) {
    const createdAt = new Date(timestamp);
    return {
      ...validPost,
      authorId,
      _id: new Types.ObjectId(id),
      createdAt,
      updatedAt: createdAt,
    };
  }

  function cursorWith(posts: ReturnType<typeof fixturePost>[]) {
    return { toArray: async () => posts } as unknown as ReturnType<
      typeof postModel.collection.find
    >;
  }
});
