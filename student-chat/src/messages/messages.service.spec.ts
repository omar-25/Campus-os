import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { RoomsService } from '../rooms/rooms.service.js';
import { MessagesService } from './messages.service.js';
import { Message } from './schemas/message.schema.js';

describe('MessagesService', () => {
  let service: MessagesService;
  const room = { _id: new Types.ObjectId() };
  const studentId = 'ST001';
  const dto = { roomId: room._id.toString(), content: 'Hello' };
  const messageModel = { create: vi.fn(), find: vi.fn() };
  const roomsService = { validateRoomAccess: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    roomsService.validateRoomAccess.mockResolvedValue(room);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MessagesService,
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
    messageModel.create.mockResolvedValue(message);

    await expect(service.sendMessage(studentId, dto)).resolves.toEqual(message);
    expect(roomsService.validateRoomAccess).toHaveBeenCalledExactlyOnceWith(
      studentId,
      dto.roomId,
    );
    expect(messageModel.create).toHaveBeenCalledExactlyOnceWith({
      roomId: room._id,
      senderId: studentId,
      content: dto.content,
    });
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
    );
    expect(messageModel.find).toHaveBeenCalledExactlyOnceWith({
      roomId: room._id,
    });
    expect(sort).toHaveBeenCalledExactlyOnceWith({ createdAt: -1, _id: -1 });
    expect(limit).toHaveBeenCalledExactlyOnceWith(50);
  });

  it('rejects writes and history requests without room access before querying messages', async () => {
    roomsService.validateRoomAccess.mockRejectedValue(new ForbiddenException());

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
