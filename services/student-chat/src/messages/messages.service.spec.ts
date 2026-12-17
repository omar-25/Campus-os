import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { AuthAccountsService } from '../auth/auth-accounts.service.js';
import { RoomsService } from '../rooms/rooms.service.js';
import { MessagesService } from './messages.service.js';
import { Message } from './schemas/message.schema.js';

describe('MessagesService', () => {
  let service: MessagesService;
  const room = { _id: new Types.ObjectId() };
  const studentId = 'ST001';
  const dto = { roomId: room._id.toString(), content: 'Hello' };
  const messageModel = { create: vi.fn(), find: vi.fn() };
  const accounts = { byId: vi.fn() };
  const session = { transaction: true };
  const roomsService = {
    validateRoomAccess: vi.fn(),
    withRoomWrite: vi.fn(),
    memberState: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    roomsService.validateRoomAccess.mockResolvedValue(room);
    roomsService.withRoomWrite.mockImplementation((_roomId, work) =>
      work(room, session),
    );
    roomsService.memberState.mockResolvedValue({ muted: false });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MessagesService,
        { provide: AuthAccountsService, useValue: accounts },
        { provide: RoomsService, useValue: roomsService },
        { provide: getModelToken(Message.name), useValue: messageModel },
      ],
    }).compile();

    service = module.get<MessagesService>(MessagesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('stores a message with the authenticated sender and authorized room', async () => {
    const message = {
      _id: new Types.ObjectId(),
      roomId: room._id,
      senderId: studentId,
      content: dto.content,
    };
    messageModel.create.mockResolvedValue([message]);

    await expect(service.sendMessage(studentId, dto)).resolves.toEqual(message);
    expect(roomsService.withRoomWrite).toHaveBeenCalledExactlyOnceWith(
      dto.roomId,
      expect.any(Function),
    );
    expect(roomsService.memberState).toHaveBeenCalledExactlyOnceWith(
      room,
      studentId,
      session,
      ['student'],
    );
    expect(messageModel.create).toHaveBeenCalledExactlyOnceWith(
      [
        {
          roomId: room._id,
          senderId: studentId,
          content: dto.content,
        },
      ],
      { session },
    );
  });

  it('blocks sending for muted members before writing the message', async () => {
    roomsService.memberState.mockResolvedValue({ muted: true });
    await expect(service.sendMessage(studentId, dto)).rejects.toThrow('muted');
    expect(messageModel.create).not.toHaveBeenCalled();
  });

  it('writes an admin message with the real subject and a trusted Auth name', async () => {
    accounts.byId.mockResolvedValue({ name: 'Verified Admin' });
    messageModel.create.mockResolvedValue([{}]);
    await service.sendMessage('ADMIN001', dto, ['admin'], 'Bearer test-token');
    expect(accounts.byId).toHaveBeenCalledExactlyOnceWith(
      'Bearer test-token',
      'ADMIN001',
    );
    expect(roomsService.memberState).toHaveBeenCalledExactlyOnceWith(
      room,
      'ADMIN001',
      session,
      ['admin'],
    );
    expect(messageModel.create).toHaveBeenCalledExactlyOnceWith(
      [
        {
          roomId: room._id,
          senderId: 'ADMIN001',
          senderName: 'Verified Admin',
          content: dto.content,
        },
      ],
      { session },
    );
  });

  it('loads the latest 50 messages for the authorized room in chronological order', async () => {
    const older = { _id: new Types.ObjectId() };
    const newer = { _id: new Types.ObjectId() };
    const limit = vi.fn(() => ({ exec: async () => [newer, older] }));
    const sort = vi.fn(() => ({ limit }));
    messageModel.find.mockReturnValue({ sort });

    await expect(service.getMessages(studentId, dto.roomId)).resolves.toEqual([
      older,
      newer,
    ]);
    expect(roomsService.validateRoomAccess).toHaveBeenCalledExactlyOnceWith(
      studentId,
      dto.roomId,
      undefined,
      ['student'],
    );
    expect(messageModel.find).toHaveBeenCalledExactlyOnceWith({
      roomId: room._id,
    });
    expect(sort).toHaveBeenCalledExactlyOnceWith({ createdAt: -1, _id: -1 });
    expect(limit).toHaveBeenCalledExactlyOnceWith(50);
  });

  it('rejects writes and history requests without room access before querying messages', async () => {
    roomsService.validateRoomAccess.mockRejectedValue(new ForbiddenException());
    roomsService.memberState.mockRejectedValue(new ForbiddenException());

    await expect(service.sendMessage(studentId, dto)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.getMessages(studentId, dto.roomId)).rejects.toThrow(
      ForbiddenException,
    );
    expect(messageModel.create).not.toHaveBeenCalled();
    expect(messageModel.find).not.toHaveBeenCalled();
  });
});
