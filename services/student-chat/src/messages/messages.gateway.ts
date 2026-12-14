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

@Catch(BadRequestException)
class MessageValidationFilter implements ExceptionFilter {
  catch(exception: BadRequestException, host: ArgumentsHost) {
    const response = exception.getResponse();

    host.switchToWs().getClient<Socket>().emit('exception', {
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

  private readonly logger = new Logger(
    MessagesGateway.name,
  );
  private readonly expiryTimers = new WeakMap<Socket, NodeJS.Timeout>();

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

      client.data.user = user;

      this.logger.log(
        `Student connected: ${user.sub}`,
      );

      client.emit('connected', {
        studentId: user.sub,
      });
    } catch {
      this.logger.warn(
        'Unauthorized socket connection',
      );

      client.disconnect(true);
    }
  }

  // Handle disconnected clients
  handleDisconnect(client: Socket) {
    clearTimeout(this.expiryTimers.get(client));
    this.expiryTimers.delete(client);

    this.logger.log(
      `Client disconnected: ${client.id}`,
    );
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
      throw new WsException(
        'Authentication required',
      );
    }

    try {
      const payload =
        await this.jwtService.verifyAsync(token);

      if (
        typeof payload.sub !== 'string' ||
        !payload.sub ||
        !Array.isArray(payload.roles) ||
        !payload.roles.includes('student')
      ) {
        throw new Error('Invalid user');
      }

      return payload;
    } catch {
      throw new WsException(
        'Invalid or expired token',
      );
    }
  }

  // Join a WebSocket room
  @SubscribeMessage('joinRoom')
  async joinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    const user = await this.authenticate(client);

    if (typeof data?.roomId !== 'string') {
      throw new WsException('Room ID is required');
    }

    try {
      const room =
        await this.roomsService.validateRoomAccess(
          user.sub,
          data.roomId,
        );

      const roomId = room._id.toString();

      await client.join(`room:${roomId}`);

      return {
        success: true,
        roomId,
      };
    } catch (error) {
      throw new WsException(
        error instanceof Error
          ? error.message
          : 'Unable to join room',
      );
    }
  }

  // Leave a WebSocket room
  @SubscribeMessage('leaveRoom')
  async leaveRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { roomId: string },
  ) {
    await this.authenticate(client);

    if (typeof data?.roomId !== 'string') {
      throw new WsException('Room ID is required');
    }

    await client.leave(`room:${data.roomId}`);

    return {
      success: true,
      roomId: data.roomId,
    };
  }

  // Send and broadcast a live message
  @SubscribeMessage('sendMessage')
  @UseFilters(MessageValidationFilter)
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) =>
        new WsException(errors),
    }),
  )
  async sendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() dto: SendMessageDto,
  ) {
    const user = await this.authenticate(client);

    try {
      const room =
        await this.roomsService.validateRoomAccess(
          user.sub,
          dto.roomId,
        );

      const socketRoom =
        `room:${room._id.toString()}`;

      if (!client.rooms.has(socketRoom)) {
        throw new WsException(
          'Join the WebSocket room first',
        );
      }

      const message =
        await this.messagesService.sendMessage(
          user.sub,
          dto,
        );

      this.server
        .to(socketRoom)
        .emit('newMessage', message);

      return {
        success: true,
        messageId: message._id.toString(),
      };
    } catch (error) {
      throw new WsException(
        error instanceof Error
          ? error.message
          : 'Unable to send message',
      );
    }
  }

  notifyMessageDeleted(deletion: { messageId: string; roomId: string }) {
    this.server.to(`room:${deletion.roomId}`).emit('messageDeleted', deletion);
  }
}
