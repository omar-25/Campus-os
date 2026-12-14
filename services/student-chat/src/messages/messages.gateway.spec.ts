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
  const roomsService = { validateRoomAccess: vi.fn() };
  const messagesService = { sendMessage: vi.fn() };

  beforeEach(() => vi.resetAllMocks());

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
        ).resolves.toEqual({ success: true, roomId });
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

  function signStudentToken(expiresIn: number, studentId = 'ST001') {
    return jwtService.sign({ sub: studentId, roles: ['student'] }, { expiresIn });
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
