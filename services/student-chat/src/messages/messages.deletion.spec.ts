import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import type { Model } from 'mongoose';
import type { AuthAccountsService } from '../auth/auth-accounts.service.js';

import type { RoomsService } from '../rooms/rooms.service.js';
import { MessagesService } from './messages.service.js';
import type { MessageDocument } from './schemas/message.schema.js';

describe('MessagesService.deleteMessage', () => {
  const message = {
    _id: new Types.ObjectId(),
    roomId: new Types.ObjectId(),
    senderId: 'ST001',
  };
  const messageId = message._id.toString();
  const roomId = message.roomId.toString();
  const student = { sub: message.senderId, roles: ['student'] };
  const admin = { sub: 'ADMIN001', roles: ['admin'] };
  const lookup = vi.fn();
  const remove = vi.fn();
  const messageModel = {
    findById: vi.fn(() => ({ exec: lookup })),
    findOneAndDelete: vi.fn(() => ({ exec: remove })),
  };
  const roomsService = { validateRoomAccess: vi.fn() };
  const service = new MessagesService(
    messageModel as unknown as Model<MessageDocument>,
    roomsService as unknown as RoomsService,
    {} as AuthAccountsService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    lookup.mockResolvedValue(message);
    remove.mockResolvedValue(message);
    roomsService.validateRoomAccess.mockResolvedValue(undefined);
  });

  it('deletes the owner’s message by ID and sender after checking room access', async () => {
    await expect(service.deleteMessage(student, messageId)).resolves.toEqual({
      messageId,
      roomId,
    });
    expect(roomsService.validateRoomAccess).toHaveBeenCalledWith(
      student.sub,
      roomId,
      undefined,
      student.roles,
    );
    expect(messageModel.findOneAndDelete).toHaveBeenCalledWith({
      _id: messageId,
      senderId: student.sub,
    });
  });

  it('does not delete another student’s message', async () => {
    await expect(
      service.deleteMessage({ ...student, sub: 'ST002' }, messageId),
    ).rejects.toThrow(ForbiddenException);
    expect(messageModel.findOneAndDelete).not.toHaveBeenCalled();
  });

  it('does not delete a student’s message if they lack room access', async () => {
    roomsService.validateRoomAccess.mockRejectedValueOnce(
      new ForbiddenException(),
    );

    await expect(service.deleteMessage(student, messageId)).rejects.toThrow(
      ForbiddenException,
    );
    expect(messageModel.findOneAndDelete).not.toHaveBeenCalled();
  });

  it('allows an administrator to delete by ID without a room membership', async () => {
    await expect(service.deleteMessage(admin, messageId)).resolves.toEqual({
      messageId,
      roomId,
    });
    expect(messageModel.findOneAndDelete).toHaveBeenCalledWith({
      _id: messageId,
    });
    expect(roomsService.validateRoomAccess).not.toHaveBeenCalled();
  });

  it('rejects a malformed message ID before querying the database', async () => {
    await expect(service.deleteMessage(student, 'invalid')).rejects.toThrow(
      BadRequestException,
    );
    expect(messageModel.findById).not.toHaveBeenCalled();
    expect(messageModel.findOneAndDelete).not.toHaveBeenCalled();
  });

  it('rejects identities without a nonempty subject', async () => {
    await expect(
      service.deleteMessage({ ...admin, sub: ' ' }, messageId),
    ).rejects.toThrow(UnauthorizedException);
    expect(messageModel.findOneAndDelete).not.toHaveBeenCalled();
  });

  it('rejects an authenticated owner who has no room grant or enrollment access', async () => {
    roomsService.validateRoomAccess.mockRejectedValueOnce(
      new ForbiddenException(),
    );
    await expect(
      service.deleteMessage({ ...student, roles: ['teacher'] }, messageId),
    ).rejects.toThrow(ForbiddenException);
    expect(messageModel.findOneAndDelete).not.toHaveBeenCalled();
  });

  it('returns not found when the message is missing', async () => {
    lookup.mockResolvedValueOnce(null);

    await expect(service.deleteMessage(student, messageId)).rejects.toThrow(
      NotFoundException,
    );
    expect(messageModel.findOneAndDelete).not.toHaveBeenCalled();
  });

  it('returns not found when another request already removed the message', async () => {
    remove.mockResolvedValueOnce(null);

    await expect(service.deleteMessage(student, messageId)).rejects.toThrow(
      NotFoundException,
    );
  });
});
