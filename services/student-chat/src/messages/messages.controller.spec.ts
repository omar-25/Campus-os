import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { MessagesController } from './messages.controller.js';
import { MessagesGateway } from './messages.gateway.js';
import { MessagesService } from './messages.service.js';

describe('MessagesController', () => {
  let controller: MessagesController;
  const messagesService = { deleteMessage: vi.fn(), sendMessage: vi.fn() };
  const messagesGateway = {
    notifyMessageDeleted: vi.fn(),
    clearTyping: vi.fn(),
  };
  const request = { user: { sub: 'ST001', roles: ['student'] } };
  const deletion = {
    messageId: '6a0000000000000000000001',
    roomId: '6a0000000000000000000002',
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [MessagesController],
      providers: [
        JwtService,
        { provide: MessagesService, useValue: messagesService },
        { provide: MessagesGateway, useValue: messagesGateway },
      ],
    }).compile();

    controller = module.get<MessagesController>(MessagesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('clears typing when REST successfully sends a message', async () => {
    const dto = { roomId: deletion.roomId, content: 'Done' };
    const message = { ...dto, senderId: request.user.sub };
    messagesService.sendMessage.mockResolvedValue(message);
    await expect(controller.sendMessage(request, dto)).resolves.toEqual(
      message,
    );
    expect(messagesGateway.clearTyping).toHaveBeenCalledExactlyOnceWith(
      dto.roomId,
      request.user.sub,
    );
  });

  it('publishes and returns the IDs after deletion succeeds', async () => {
    messagesService.deleteMessage.mockResolvedValue(deletion);

    await expect(
      controller.deleteMessage(request, deletion.messageId),
    ).resolves.toEqual({ success: true, ...deletion });
    expect(messagesService.deleteMessage).toHaveBeenCalledWith(
      request.user,
      deletion.messageId,
    );
    expect(
      messagesGateway.notifyMessageDeleted,
    ).toHaveBeenCalledExactlyOnceWith(deletion);
  });

  it('does not publish an event when the deletion is rejected', async () => {
    messagesService.deleteMessage.mockRejectedValue(new ForbiddenException());

    await expect(
      controller.deleteMessage(request, deletion.messageId),
    ).rejects.toThrow(ForbiddenException);
    expect(messagesGateway.notifyMessageDeleted).not.toHaveBeenCalled();
  });
});
