import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  ConnectedSocket,
  MessageBody,
  WsException,
} from '@nestjs/websockets';

import {
  BadRequestException,
  Catch,
  Logger,
  ValidationPipe,
  UseFilters,
  UsePipes,
} from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';

import { JwtService } from '@nestjs/jwt';
import { Server, Socket } from 'socket.io';

import { RoomsService } from '../rooms/rooms.service.js';
import { MessagesService } from './messages.service.js';
import { SendMessageDto } from './dto/send-message.dto.js';
import { RoomTyping } from './room-typing.js';

@Catch(BadRequestException)
class MessageValidationFilter implements ExceptionFilter {
  catch(exception: BadRequestException, host: ArgumentsHost) {
    const response = exception.getResponse();

    host
      .switchToWs()
      .getClient<Socket>()
      .emit('exception', {
        status: 'error',
        message:
          typeof response === 'object' && 'message' in response
            ? response.message
            : exception.message,
      });
  }
}

@WebSocketGateway({
  cors: {
    origin: 'http://localhost:3000',
  },
  transports: ['websocket'],
})
export class MessagesGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(MessagesGateway.name);
  private readonly expiryTimers = new WeakMap<Socket, NodeJS.Timeout>();
  private readonly connections = new Map<string, Set<string>>();
  private readonly socketAccess = new Map<string, Promise<void>>();
  private readonly typing = new RoomTyping((roomId, typist, typing) => {
    this.server
      .to(`room:${roomId}`)
      .emit('roomTypingChanged', { roomId, ...typist, typing });
  });

  constructor(
    private readonly jwtService: JwtService,
    private readonly roomsService: RoomsService,
    private readonly messagesService: MessagesService,
  ) {}

  // Authenticate new connections
  async handleConnection(client: Socket) {
    try {
      const user = await this.authenticate(client);

      if (!client.connected) return;

      if (typeof user.exp === 'number') {
        this.scheduleTokenExpiry(client, user.exp * 1000);
        if (!client.connected) return;
      }

      await client.join(`student:${user.sub}`);
      if (!client.connected) return;
      client.data.user = user;
      const active = this.connections.get(user.sub) ?? new Set<string>();
      const firstConnection = active.size === 0;
      active.add(client.id);
      this.connections.set(user.sub, active);

      this.logger.log(`Student connected: ${user.sub}`);

      client.emit('connected', {
        studentId: user.sub,
      });
      if (firstConnection) void this.publishPresence(user);
    } catch {
      this.logger.warn('Unauthorized socket connection');

      client.disconnect(true);
    }
  }

  // Handle disconnected clients
  handleDisconnect(client: Socket) {
    this.typing.clearSocket(client.id);
    clearTimeout(this.expiryTimers.get(client));
    this.expiryTimers.delete(client);
    const user = client.data.user as
      { sub: string; roles: string[] } | undefined;
    if (user) {
      const active = this.connections.get(user.sub);
      if (active?.delete(client.id) && active.size === 0) {
        this.connections.delete(user.sub);
        void this.publishPresence(user);
      }
    }

    this.logger.log(`Client disconnected: ${client.id}`);
  }

  private scheduleTokenExpiry(client: Socket, expiresAt: number): void {
    const remaining = expiresAt - Date.now();

    if (remaining <= 0) {
      client.disconnect(true);
      return;
    }

    // Node timers support delays up to a signed 32-bit integer.
    const timer = setTimeout(
      () => this.scheduleTokenExpiry(client, expiresAt),
      Math.min(remaining, 2 ** 31 - 1),
    );
    this.expiryTimers.set(client, timer);
  }

  // Verify the JWT
  private async authenticate(client: Socket) {
    const token = client.handshake.auth?.token;

    if (typeof token !== 'string' || !token) {
      throw new WsException('Authentication required');
    }

    try {
      const payload = await this.jwtService.verifyAsync(token);

      if (
        typeof payload.sub !== 'string' ||
        !payload.sub ||
        !Array.isArray(payload.roles) ||
        !payload.roles.length ||
        !payload.roles.every(
          (role: unknown) => typeof role === 'string' && role.length > 0,
        )
      ) {
        throw new Error('Invalid user');
      }

      return payload as { sub: string; roles: string[]; exp?: number };
    } catch {
      throw new WsException('Invalid or expired token');
    }
  }

  // Join a WebSocket room
  @SubscribeMessage('joinRoom')
  async joinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    const user = this.authenticatedSocketUser(client);

    if (typeof data?.roomId !== 'string') {
      throw new WsException('Room ID is required');
    }

    try {
      return await this.withSocketAccess(user.sub, async () => {
        this.authenticatedSocketUser(client);
        const room = await this.roomsService.validateRoomAccess(
          user.sub,
          data.roomId,
          undefined,
          user.roles,
        );
        const roomId = room._id.toString();
        const channel = `room:${roomId}`;
        const members = await this.roomMembers(roomId);
        const { muted } = await this.roomsService.memberState(
          room,
          user.sub,
          undefined,
          user.roles,
        );
        this.authenticatedSocketUser(client);
        await client.join(channel);
        if (!client.rooms.has(channel))
          throw new WsException('Room access was removed');
        client.to(channel).emit('roomMembersChanged', { roomId, members });
        const typing = this.typing.snapshot(roomId);
        return {
          success: true,
          roomId,
          muted,
          members,
          ...(typing.length ? { typing } : {}),
        };
      });
    } catch (error) {
      throw new WsException(
        error instanceof Error ? error.message : 'Unable to join room',
      );
    }
  }

  // Leave a WebSocket room
  @SubscribeMessage('leaveRoom')
  async leaveRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    const user = this.authenticatedSocketUser(client);

    if (typeof data?.roomId !== 'string') {
      throw new WsException('Room ID is required');
    }

    const roomId = data.roomId.toLowerCase();
    return this.withSocketAccess(user.sub, async () => {
      this.typing.stop(roomId, client.id);
      await client.leave(`room:${roomId}`);
      return { success: true, roomId: data.roomId };
    });
  }

  @SubscribeMessage('typingStart')
  async startTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    const user = this.authenticatedSocketUser(client);
    const roomId = this.typingRoom(data);
    const channel = `room:${roomId}`;
    if (!client.rooms.has(channel))
      throw new WsException('Join the WebSocket room first');
    try {
      await this.typing.start(roomId, client.id, user.sub, async () => {
        const room = await this.roomsService.getRoom(roomId);
        const { muted, displayName } = await this.roomsService.memberState(
          room,
          user.sub,
          undefined,
          user.roles,
        );
        if (!client.connected || !client.rooms.has(channel))
          throw new WsException('Room access was removed');
        if (muted) throw new WsException('You are muted in this room');
        return displayName;
      });
    } catch (error) {
      throw new WsException(
        error instanceof Error
          ? error.message
          : 'Unable to share typing status',
      );
    }
  }

  @SubscribeMessage('typingStop')
  stopTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    this.authenticatedSocketUser(client);
    this.typing.stop(this.typingRoom(data), client.id);
  }

  private authenticatedSocketUser(client: Socket) {
    const user = client.data.user as
      Awaited<ReturnType<MessagesGateway['authenticate']>> | undefined;
    if (
      !client.connected ||
      !user ||
      (user.exp !== undefined && user.exp * 1000 <= Date.now())
    ) {
      throw new WsException('Authentication required');
    }
    return user;
  }

  private async withSocketAccess<T>(
    studentId: string,
    operation: () => Promise<T>,
  ) {
    // A course kick may revoke several rooms. Serialize across all of the member's sockets and rooms.
    const previous = this.socketAccess.get(studentId) ?? Promise.resolve();
    const current = previous.then(operation);
    const complete = current.then(
      () => undefined,
      () => undefined,
    );
    this.socketAccess.set(studentId, complete);
    try {
      return await current;
    } finally {
      if (this.socketAccess.get(studentId) === complete) {
        this.socketAccess.delete(studentId);
      }
    }
  }

  private typingRoom(data: { roomId: string }) {
    if (
      typeof data?.roomId !== 'string' ||
      !/^[a-f\d]{24}$/i.test(data.roomId)
    ) {
      throw new WsException('Invalid room ID');
    }
    return data.roomId.toLowerCase();
  }

  clearTyping(roomId: string, studentId: string) {
    this.typing.clearRoom(roomId, studentId);
  }

  // Send and broadcast a live message
  @SubscribeMessage('sendMessage')
  @UseFilters(MessageValidationFilter)
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => new WsException(errors),
    }),
  )
  async sendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() dto: SendMessageDto,
  ) {
    const user = await this.authenticate(client);

    try {
      const room = await this.roomsService.validateRoomAccess(
        user.sub,
        dto.roomId,
        undefined,
        user.roles,
      );

      const socketRoom = `room:${room._id.toString()}`;

      if (!client.rooms.has(socketRoom)) {
        throw new WsException('Join the WebSocket room first');
      }

      const message = await this.messagesService.sendMessage(
        user.sub,
        dto,
        user.roles,
        `Bearer ${client.handshake.auth.token}`,
      );

      this.typing.stop(String(room._id), client.id);
      this.server.to(socketRoom).emit('newMessage', message);

      return {
        success: true,
        messageId: message._id.toString(),
      };
    } catch (error) {
      throw new WsException(
        error instanceof Error ? error.message : 'Unable to send message',
      );
    }
  }

  notifyMessageDeleted(deletion: { messageId: string; roomId: string }) {
    this.server.to(`room:${deletion.roomId}`).emit('messageDeleted', deletion);
  }

  notifyMuted({
    roomId,
    studentId,
    muted,
  }: {
    roomId: string;
    studentId: string;
    muted: boolean;
  }) {
    if (muted) this.typing.clearRoom(roomId, studentId);
    this.server
      .to(`student:${studentId}`)
      .emit('roomMuteChanged', { roomId, muted });
    void this.publishMembers(roomId);
  }

  kickMember(roomId: string, studentId: string) {
    return this.withSocketAccess(studentId, async () => {
      const suspended: { socket: Socket; roomId: string }[] = [];
      let kicked;
      try {
        kicked = await this.roomsService.kickMember(
          roomId,
          studentId,
          async (roomIds) => {
            // Leave before the database commits. Repeated transaction callbacks skip sockets that already left.
            for (const socketId of this.connections.get(studentId) ?? []) {
              const socket = this.server.sockets.sockets.get(socketId);
              if (!socket) continue;
              for (const affectedId of roomIds) {
                const channel = `room:${affectedId}`;
                if (!socket.rooms.has(channel)) continue;
                suspended.push({ socket, roomId: affectedId });
                await socket.leave(channel);
              }
            }
          },
        );
      } catch (error) {
        for (const { socket, roomId: suspendedId } of suspended) {
          if (!socket.connected) continue;
          try {
            const user = this.authenticatedSocketUser(socket);
            await this.roomsService.validateRoomAccess(
              user.sub,
              suspendedId,
              undefined,
              user.roles,
            );
            this.authenticatedSocketUser(socket);
            await socket.join(`room:${suspendedId}`);
          } catch {
            socket.disconnect(true);
          }
        }
        throw error;
      }

      for (const affectedId of kicked.roomIds) {
        this.typing.clearRoom(affectedId, studentId);
        this.server.to(`student:${studentId}`).emit('roomAccessRevoked', {
          roomId: affectedId,
          reason: 'kicked',
        });
        void this.publishMembers(affectedId);
      }
      return kicked;
    });
  }

  notifyRoomsDeleted({
    roomIds,
    memberships,
  }: {
    roomIds: string[];
    memberships: { roomId: string; studentId: string }[];
  }) {
    for (const roomId of roomIds) {
      const channel = `room:${roomId}`;
      const affected = memberships
        .filter((membership) => membership.roomId === roomId)
        .map(({ studentId }) => `student:${studentId}`);
      this.server
        .to([channel, ...affected])
        .emit('roomAccessRevoked', { roomId, reason: 'deleted' });
      this.server.in(channel).socketsLeave(channel);
      this.typing.clearRoom(roomId);
    }
  }

  notifySubgroupRequest(request: {
    _id: { toString(): string } | string;
    studentId: string;
    status: string;
    parentRoomId?: { toString(): string } | string;
  }) {
    this.server
      .to(`student:${request.studentId}`)
      .emit('subgroupRequestUpdated', {
        requestId: String(request._id),
        status: request.status,
      });
    if (request.status === 'approved' && request.parentRoomId) {
      this.notifySubgroupsChanged(
        String(request.parentRoomId),
        request.studentId,
      );
    }
  }

  notifySubgroupsChanged(parentRoomId: string, exceptStudentId?: string) {
    const recipients = this.server.to(`room:${parentRoomId}`);
    const authorized = exceptStudentId
      ? recipients.except(`student:${exceptStudentId}`)
      : recipients;
    authorized.emit('roomSubgroupsChanged', { parentRoomId });
  }

  notifyGranted({ roomId, studentId }: { roomId: string; studentId: string }) {
    this.server
      .to(`student:${studentId}`)
      .emit('roomAccessGranted', { roomId });
    void this.publishMembers(roomId);
  }

  async roomMembers(roomId: string) {
    const members = await this.roomsService.getRoomMembers(roomId);
    return members.map((member) => ({
      ...member,
      online: this.connections.has(member.studentId),
    }));
  }

  private async publishMembers(roomId: string) {
    try {
      const members = await this.roomMembers(roomId);
      this.server
        .to(`room:${roomId}`)
        .emit('roomMembersChanged', { roomId, members });
    } catch {
      this.logger.warn('Could not synchronize a room roster');
    }
  }

  private async publishPresence({
    sub,
    roles,
  }: {
    sub: string;
    roles: string[];
  }) {
    try {
      const rooms = await this.roomsService.getMyRooms(sub, roles);
      for (const room of rooms) {
        const roomId = String(room._id);
        this.server.to(`room:${roomId}`).emit('roomPresenceChanged', {
          roomId,
          studentId: sub,
          online: this.connections.has(sub),
        });
      }
    } catch {
      this.logger.warn('Could not synchronize room presence');
    }
  }
}
