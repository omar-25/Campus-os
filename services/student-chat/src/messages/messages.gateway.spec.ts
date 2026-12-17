import type { AddressInfo } from 'node:net';

import { ForbiddenException, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Socket } from 'socket.io';
import { io } from 'socket.io-client';
import type { Socket as ClientSocket } from 'socket.io-client';

import { RoomsService } from '../rooms/rooms.service.js';
import { MessagesGateway } from './messages.gateway.js';
import { MessagesService } from './messages.service.js';

describe('MessagesGateway', () => {
  const jwtService = new JwtService({ secret: 'student-chat-test' });
  const roomsService = {
    getRoom: vi.fn(),
    validateRoomAccess: vi.fn(),
    memberState: vi.fn(),
    getMyRooms: vi.fn(),
    getRoomMembers: vi.fn(),
    kickMember:
      vi.fn<
        (
          roomId: string,
          studentId: string,
          beforeCommit: (rooms: string[]) => Promise<void>,
        ) => Promise<{ roomIds: string[]; studentId: string }>
      >(),
  };
  const messagesService = { sendMessage: vi.fn() };

  beforeEach(() => {
    vi.resetAllMocks();
    roomsService.memberState.mockResolvedValue({ muted: false });
    roomsService.getMyRooms.mockResolvedValue([]);
    roomsService.getRoomMembers.mockResolvedValue([]);
    roomsService.kickMember.mockImplementation(
      async (roomId, studentId, beforeCommit) => {
        const roomIds = [roomId];
        await beforeCommit(roomIds);
        return { roomIds, studentId };
      },
    );
  });

  it('broadcasts typing only in the authorized room, clears on send, and rejects muted or unjoined users', async () => {
    const roomId = '6a0000000000000000000001';
    const channel = { roomId };
    roomsService.getRoom.mockResolvedValue({ _id: roomId });
    roomsService.validateRoomAccess.mockResolvedValue({ _id: roomId });
    roomsService.memberState.mockImplementation(
      async (_, studentId: string) => ({
        muted: studentId === 'MUTED',
        displayName: studentId === 'ST001' ? 'Kareem' : undefined,
      }),
    );
    messagesService.sendMessage.mockResolvedValue({
      _id: 'message-id',
      roomId,
    });
    const { app, url } = await startGateway();
    const [author, receiver, outsider, muted] = [
      'ST001',
      'ST002',
      'OUT',
      'MUTED',
    ].map((id) => createClient(url, signStudentToken(30, id)));
    const clients = [author, receiver, outsider, muted];
    const hidden = vi.fn();
    outsider.on('roomTypingChanged', hidden);
    try {
      await Promise.all(
        clients.map(async (client) => {
          const ready = waitForEvent(client, 'connected');
          client.connect();
          await ready;
          if (client !== outsider)
            await client.timeout(2000).emitWithAck('joinRoom', channel);
        }),
      );
      const unjoined = waitForEvent(outsider, 'exception');
      outsider.emit('typingStart', channel);
      await expect(unjoined).resolves.toMatchObject({
        message: 'Join the WebSocket room first',
      });
      const forbidden = waitForEvent(muted, 'exception');
      muted.emit('typingStart', channel);
      await expect(forbidden).resolves.toMatchObject({
        message: 'You are muted in this room',
      });
      const started = waitForEvent(receiver, 'roomTypingChanged');
      author.emit('typingStart', { roomId, displayName: 'Spoofed name' });
      await expect(started).resolves.toEqual({
        roomId,
        studentId: 'ST001',
        displayName: 'Kareem',
        typing: true,
      });
      const stopped = waitForEvent(receiver, 'roomTypingChanged');
      await author
        .timeout(2000)
        .emitWithAck('sendMessage', { roomId, content: 'Finished typing' });
      await expect(stopped).resolves.toEqual({
        roomId,
        studentId: 'ST001',
        typing: false,
      });
      const restarted = waitForEvent(receiver, 'roomTypingChanged');
      author.emit('typingStart', channel);
      await expect(restarted).resolves.toMatchObject({ typing: true });
      const kicked = waitForEvent(receiver, 'roomTypingChanged');
      await app.get(MessagesGateway).kickMember(roomId, 'ST001');
      await expect(kicked).resolves.toEqual({
        roomId,
        studentId: 'ST001',
        typing: false,
      });
      expect(hidden).not.toHaveBeenCalled();
    } finally {
      clients.forEach((client) => client.disconnect());
      await app.close();
    }
  });

  it('keeps request decisions private and refreshes only the authorized course’s subgroup catalog', async () => {
    const parentRoomId = '6a0000000000000000000001';
    roomsService.validateRoomAccess.mockResolvedValue({ _id: parentRoomId });
    const { app, url } = await startGateway();
    const clients = ['ST001', 'ST001', 'ST002', 'unrelated'].map((id) =>
      createClient(url, signStudentToken(30, id)),
    );
    const [tab, device, peer, other] = clients;
    const hidden = vi.fn();
    peer.on('subgroupRequestUpdated', hidden);
    other.on('subgroupRequestUpdated', hidden);
    other.on('roomSubgroupsChanged', hidden);
    try {
      await Promise.all(
        clients.map(async (socket) => {
          const ready = waitForEvent(socket, 'connected');
          socket.connect();
          await ready;
        }),
      );
      await peer
        .timeout(2000)
        .emitWithAck('joinRoom', { roomId: parentRoomId });
      const updated = waitForEvent(peer, 'roomSubgroupsChanged');
      for (const status of ['approved', 'rejected']) {
        const requestId = '6a0000000000000000000003';
        const received = [tab, device].map((socket) =>
          waitForEvent(socket, 'subgroupRequestUpdated'),
        );
        app.get(MessagesGateway).notifySubgroupRequest({
          _id: requestId,
          studentId: 'ST001',
          status,
          parentRoomId,
        });
        await expect(Promise.all(received)).resolves.toEqual([
          { requestId, status },
          { requestId, status },
        ]);
      }
      await expect(updated).resolves.toEqual({ parentRoomId });
      expect(hidden).not.toHaveBeenCalled();
    } finally {
      clients.forEach((socket) => socket.disconnect());
      await app.close();
    }
  });

  it('disconnects a student when the socket JWT expires', async () => {
    const module = await createTestingModule();
    const gateway = module.get(MessagesGateway);

    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const client = {
      connected: true,
      data: {},
      handshake: { auth: { token: signStudentToken(2) } },
      emit: vi.fn(),
      join: vi.fn(),
      disconnect: vi.fn(),
    };
    const socket = client as unknown as Socket;

    try {
      await gateway.handleConnection(socket);
      expect(client.emit).toHaveBeenCalledWith('connected', {
        studentId: 'ST001',
      });

      vi.advanceTimersByTime(1999);
      expect(client.disconnect).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      expect(client.disconnect).toHaveBeenCalledExactlyOnceWith(true);
    } finally {
      gateway.handleDisconnect(socket);
      vi.useRealTimers();
      await module.close();
    }
  });

  it('reports invalid messages on the exception event with the global pipe enabled', async () => {
    const { app, url } = await startGateway();
    const client = createClient(url, signStudentToken(30));

    try {
      const connected = waitForEvent(client, 'connected');
      client.connect();
      await connected;

      const rejected = waitForEvent(client, 'exception');
      client.emit('sendMessage', { roomId: 'invalid', content: 'hello' });

      await expect(rejected).resolves.toEqual({
        status: 'error',
        message: ['roomId must be a mongodb id'],
      });
      expect(roomsService.validateRoomAccess).not.toHaveBeenCalled();
      expect(messagesService.sendMessage).not.toHaveBeenCalled();
    } finally {
      client.disconnect();
      await app.close();
    }
  });

  it.each([
    ['missing', undefined],
    ['invalid', 'invalid'],
    ['expired', signStudentToken(-1)],
  ])(
    'disconnects a socket with a %s JWT during authentication',
    async (_label, token) => {
      const { app, url } = await startGateway();
      const client = createClient(url, token);
      const authenticated = vi.fn();
      client.on('connected', authenticated);

      try {
        const disconnected = waitForEvent(client, 'disconnect');
        client.connect();

        await expect(disconnected).resolves.toBe('io server disconnect');
        expect(authenticated).not.toHaveBeenCalled();
      } finally {
        client.disconnect();
        await app.close();
      }
    },
  );

  it('broadcasts new and deleted messages only to students who can access and join the room', async () => {
    const roomId = '6a0000000000000000000001';
    const messageId = '6a0000000000000000000002';
    const dto = { roomId, content: 'Hello' };
    const message = { ...dto, _id: messageId, senderId: 'ST001' };
    const deletion = { roomId, messageId };
    roomsService.validateRoomAccess.mockImplementation(
      async (studentId: string) => {
        if (studentId === 'ST003') {
          throw new ForbiddenException('You are not enrolled in this course');
        }
        return { _id: roomId };
      },
    );
    messagesService.sendMessage.mockResolvedValue(message);

    const { app, url } = await startGateway();
    const clients = ['ST001', 'ST002', 'ST003'].map((id) =>
      createClient(url, signStudentToken(30, id)),
    );
    const [sender, member, outsider] = clients;
    const unexpectedEvent = vi.fn();
    outsider.on('newMessage', unexpectedEvent);
    outsider.on('messageDeleted', unexpectedEvent);

    try {
      await Promise.all(
        clients.map((client) => {
          const connected = waitForEvent(client, 'connected');
          client.connect();
          return connected;
        }),
      );
      for (const client of [sender, member]) {
        await expect(
          client.timeout(2000).emitWithAck('joinRoom', { roomId }),
        ).resolves.toEqual({
          success: true,
          roomId,
          muted: false,
          members: [],
        });
      }
      for (const [event, payload] of [
        ['joinRoom', { roomId }],
        ['sendMessage', dto],
      ] as const) {
        const rejected = waitForEvent(outsider, 'exception');
        outsider.emit(event, payload);
        await expect(rejected).resolves.toMatchObject({
          message: 'You are not enrolled in this course',
        });
      }
      expect(messagesService.sendMessage).not.toHaveBeenCalled();

      const received = [sender, member].map((client) =>
        waitForEvent(client, 'newMessage'),
      );
      await expect(
        sender.timeout(2000).emitWithAck('sendMessage', dto),
      ).resolves.toEqual({ success: true, messageId });
      await expect(Promise.all(received)).resolves.toEqual([message, message]);

      const deleted = [sender, member].map((client) =>
        waitForEvent(client, 'messageDeleted'),
      );
      app.get(MessagesGateway).notifyMessageDeleted(deletion);
      await expect(Promise.all(deleted)).resolves.toEqual([deletion, deletion]);
      expect(unexpectedEvent).not.toHaveBeenCalled();
    } finally {
      clients.forEach((client) => client.disconnect());
      await app.close();
    }
  });

  it('keeps a member online across two connections and resynchronizes after reconnect', async () => {
    const roomId = '6a0000000000000000000001';
    const member = { studentId: 'ST001', muted: false };
    roomsService.getMyRooms.mockImplementation(async (id: string) =>
      id === member.studentId ? [{ _id: roomId }] : [],
    );
    roomsService.getRoomMembers.mockResolvedValue([member]);
    roomsService.validateRoomAccess.mockImplementation(async (id: string) => {
      if (id === 'outsider') throw new ForbiddenException();
      return { _id: roomId };
    });
    const { app, url } = await startGateway();
    const admin = createClient(
      url,
      jwtService.sign({ sub: 'ADMIN', roles: ['admin'] }, { expiresIn: 30 }),
    );
    const first = createClient(url, signStudentToken(30));
    const second = createClient(url, signStudentToken(30));
    const outsider = createClient(url, signStudentToken(30, 'outsider'));
    const hidden = vi.fn();
    outsider.on('roomPresenceChanged', hidden);
    outsider.on('roomMembersChanged', hidden);
    const socketGateway = app.get(MessagesGateway);
    const presence = vi.fn();
    admin.on('roomPresenceChanged', presence);
    const join = (socket: ClientSocket) =>
      socket.timeout(2000).emitWithAck('joinRoom', { roomId });
    async function connect(socket: ClientSocket) {
      const ready = waitForEvent(socket, 'connected');
      socket.connect();
      await ready;
    }

    try {
      await connect(outsider);
      await connect(admin);
      await expect(join(admin)).resolves.toMatchObject({
        members: [{ ...member, online: false }],
      });
      const online = waitForEvent(admin, 'roomPresenceChanged');
      await connect(first);
      await expect(online).resolves.toEqual({
        roomId,
        studentId: 'ST001',
        online: true,
      });
      await connect(second);
      const gone = new Promise<void>((resolve) =>
        socketGateway.server.sockets.sockets
          .get(first.id!)!
          .once('disconnect', () => resolve()),
      );
      first.disconnect();
      await gone;
      await expect(join(admin)).resolves.toMatchObject({
        members: [{ ...member, online: true }],
      });
      expect(presence).toHaveBeenCalledOnce();

      const offline = waitForEvent(admin, 'roomPresenceChanged');
      second.disconnect();
      await expect(offline).resolves.toEqual({
        roomId,
        studentId: 'ST001',
        online: false,
      });

      const back = waitForEvent(admin, 'roomPresenceChanged');
      await connect(first);
      await expect(back).resolves.toEqual({
        roomId,
        studentId: 'ST001',
        online: true,
      });
      await expect(join(first)).resolves.toMatchObject({
        members: [{ ...member, online: true }],
      });
      expect(hidden).not.toHaveBeenCalled();

      const dto = { roomId, content: 'Live admin message' };
      const message = { ...dto, _id: 'message-id', senderId: 'ADMIN' };
      messagesService.sendMessage.mockResolvedValue(message);
      const received = waitForEvent(first, 'newMessage');
      await expect(
        admin.timeout(2000).emitWithAck('sendMessage', dto),
      ).resolves.toEqual({ success: true, messageId: message._id });
      await expect(received).resolves.toEqual(message);
      expect(messagesService.sendMessage).toHaveBeenCalledExactlyOnceWith(
        'ADMIN',
        dto,
        ['admin'],
        expect.stringMatching(/^Bearer /),
      );
    } finally {
      for (const socket of [admin, first, second, outsider])
        socket.disconnect();
      await app.close();
    }
  });

  it('targets mute and kick events and removes active sockets on kick and deletion', async () => {
    const roomId = '6a0000000000000000000001';
    roomsService.validateRoomAccess.mockResolvedValue({ _id: roomId });
    const { app, url } = await startGateway();
    const gateway = app.get(MessagesGateway);
    const a = createClient(url, signStudentToken(30, 'ST001'));
    const b = createClient(url, signStudentToken(30, 'ST002'));
    const unexpected = vi.fn();
    b.on('roomMuteChanged', unexpected);
    try {
      for (const socket of [a, b]) {
        const connected = waitForEvent(socket, 'connected');
        socket.connect();
        await connected;
        await socket.timeout(2000).emitWithAck('joinRoom', { roomId });
      }
      const mute = waitForEvent(a, 'roomMuteChanged');
      gateway.notifyMuted({ roomId, studentId: 'ST001', muted: true });
      await expect(mute).resolves.toEqual({ roomId, muted: true });
      messagesService.sendMessage.mockRejectedValueOnce(
        new ForbiddenException('You are muted in this room'),
      );
      const denied = waitForEvent(a, 'exception');
      a.emit('sendMessage', { roomId, content: 'Blocked' });
      await expect(denied).resolves.toMatchObject({
        message: 'You are muted in this room',
      });
      expect(unexpected).not.toHaveBeenCalled();

      const kicked = waitForEvent(a, 'roomAccessRevoked');
      await gateway.kickMember(roomId, 'ST001');
      await expect(kicked).resolves.toEqual({ roomId, reason: 'kicked' });
      expect(await gateway.server.in(`room:${roomId}`).allSockets()).toEqual(
        new Set([b.id]),
      );
      const deleted = waitForEvent(b, 'roomAccessRevoked');
      gateway.notifyRoomsDeleted({
        roomIds: [roomId],
        memberships: [{ roomId, studentId: 'ST002' }],
      });
      await expect(deleted).resolves.toEqual({ roomId, reason: 'deleted' });
      expect(
        (await gateway.server.in(`room:${roomId}`).allSockets()).size,
      ).toBe(0);
    } finally {
      a.disconnect();
      b.disconnect();
      await app.close();
    }
  });

  it('finishes an in-flight subgroup join before a course kick removes every affected subscription for the member', async () => {
    const courseId = '6a0000000000000000000001';
    const subgroupId = '6a0000000000000000000002';
    const { app, url } = await startGateway();
    const gateway = app.get(MessagesGateway);
    const tab = createClient(url, signStudentToken(30));
    const secondTab = createClient(url, signStudentToken(30));
    const observer = createClient(url, signStudentToken(30, 'ST002'));
    const checkingRoster = deferred();
    const resumeJoin = deferred();
    roomsService.validateRoomAccess.mockImplementation(async (_, roomId) => ({
      _id: roomId,
    }));

    try {
      const [joining, alreadyJoined, watching] = await Promise.all(
        [tab, secondTab, observer].map((client) => connect(client, gateway)),
      );
      await gateway.joinRoom(alreadyJoined, { roomId: courseId });
      await gateway.joinRoom(alreadyJoined, { roomId: subgroupId });
      await gateway.joinRoom(watching, { roomId: subgroupId });
      roomsService.getRoomMembers.mockImplementationOnce(async () => {
        checkingRoster.resolve();
        await resumeJoin.promise;
        return [];
      });
      const join = gateway.joinRoom(joining, { roomId: subgroupId });
      await checkingRoster.promise;
      expect(joining.rooms.has(`room:${subgroupId}`)).toBe(false);

      roomsService.kickMember.mockImplementationOnce(
        async (_, studentId, beforeCommit) => {
          expect(joining.rooms.has(`room:${subgroupId}`)).toBe(true);
          const roomIds = [courseId, subgroupId];
          await beforeCommit(roomIds);
          expect(
            await gateway.server.in(`room:${courseId}`).allSockets(),
          ).toEqual(new Set());
          expect(
            await gateway.server.in(`room:${subgroupId}`).allSockets(),
          ).toEqual(new Set([watching.id]));
          return { roomIds, studentId };
        },
      );
      const kick = gateway.kickMember(courseId, 'ST001');
      resumeJoin.resolve();

      await expect(join).resolves.toMatchObject({
        success: true,
        roomId: subgroupId,
      });
      await expect(kick).resolves.toEqual({
        roomIds: [courseId, subgroupId],
        studentId: 'ST001',
      });
      expect(
        await gateway.server.in(`room:${subgroupId}`).allSockets(),
      ).toEqual(new Set([watching.id]));
    } finally {
      resumeJoin.resolve();
      [tab, secondTab, observer].forEach((client) => client.disconnect());
      await app.close();
    }
  });

  it('queues a concurrent join until the kick commits and leaves the kicked socket outside the broadcast room', async () => {
    const roomId = '6a0000000000000000000001';
    const channel = `room:${roomId}`;
    const { app, url } = await startGateway();
    const gateway = app.get(MessagesGateway);
    const client = createClient(url, signStudentToken(30));
    const readyToCommit = deferred();
    const commit = deferred();
    const order: string[] = [];
    let revoked = false;
    roomsService.validateRoomAccess.mockImplementation(async () => {
      order.push('check membership');
      if (revoked)
        throw new ForbiddenException('You are not a member of this room');
      return { _id: roomId };
    });

    try {
      const socket = await connect(client, gateway);
      await gateway.joinRoom(socket, { roomId });
      order.length = 0;
      roomsService.kickMember.mockImplementationOnce(
        async (_, studentId, beforeCommit) => {
          await beforeCommit([roomId]);
          readyToCommit.resolve();
          await commit.promise;
          revoked = true;
          order.push('commit revocation');
          return { roomIds: [roomId], studentId };
        },
      );

      const kick = gateway.kickMember(roomId, 'ST001');
      await readyToCommit.promise;
      expect(socket.rooms.has(channel)).toBe(false);
      const join = expect(gateway.joinRoom(socket, { roomId })).rejects.toThrow(
        'not a member',
      );
      commit.resolve();
      await kick;
      await join;

      expect(order).toEqual(['commit revocation', 'check membership']);
      expect(await gateway.server.in(channel).allSockets()).toEqual(new Set());
    } finally {
      commit.resolve();
      client.disconnect();
      await app.close();
    }
  });

  it('restores a subscription after a failed kick when the membership still exists', async () => {
    const roomId = '6a0000000000000000000001';
    const channel = `room:${roomId}`;
    const { app, url } = await startGateway();
    const gateway = app.get(MessagesGateway);
    const client = createClient(url, signStudentToken(30));
    roomsService.validateRoomAccess.mockResolvedValue({ _id: roomId });

    try {
      const socket = await connect(client, gateway);
      await gateway.joinRoom(socket, { roomId });
      roomsService.kickMember.mockImplementationOnce(
        async (_, __, beforeCommit) => {
          await beforeCommit([roomId]);
          expect(socket.rooms.has(channel)).toBe(false);
          throw new Error('Transaction aborted');
        },
      );
      await expect(gateway.kickMember(roomId, 'ST001')).rejects.toThrow(
        'Transaction aborted',
      );
      expect(socket.rooms.has(channel)).toBe(true);
      expect(roomsService.validateRoomAccess).toHaveBeenCalledTimes(2);
    } finally {
      client.disconnect();
      await app.close();
    }
  });

  async function connect(client: ClientSocket, gateway: MessagesGateway) {
    const ready = waitForEvent(client, 'connected');
    client.connect();
    await ready;
    return gateway.server.sockets.sockets.get(client.id!)!;
  }

  function deferred() {
    let resolve!: () => void;
    const promise = new Promise<void>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }

  function signStudentToken(expiresIn: number, studentId = 'ST001') {
    return jwtService.sign(
      { sub: studentId, roles: ['student'] },
      { expiresIn },
    );
  }

  function createClient(url: string, token?: string) {
    return io(url, {
      transports: ['websocket'],
      auth: { token },
      reconnection: false,
      autoConnect: false,
    });
  }

  async function startGateway() {
    const module = await createTestingModule();
    const app = module.createNestApplication({ logger: false });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address() as AddressInfo;
    return { app, url: `http://127.0.0.1:${port}` };
  }

  function waitForEvent(client: ClientSocket, event: string) {
    return new Promise<unknown>((resolve, reject) => {
      const receive = (payload: unknown) => {
        clearTimeout(timeout);
        resolve(payload);
      };
      const timeout = setTimeout(() => {
        client.off(event, receive);
        reject(new Error(`Timed out waiting for ${event}`));
      }, 2000);

      client.once(event, receive);
    });
  }

  function createTestingModule() {
    return Test.createTestingModule({
      providers: [
        MessagesGateway,
        { provide: JwtService, useValue: jwtService },
        { provide: RoomsService, useValue: roomsService },
        { provide: MessagesService, useValue: messagesService },
      ],
    }).compile();
  }
});
