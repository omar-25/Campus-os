import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('should return the gateway name', () => {
    expect(appController.getHello()).toBe('Campus OS API Gateway');
  });

  it('should return a healthy gateway status', () => {
    const result = appController.getHealth();

    expect(result.status).toBe('ok');
    expect(result.service).toBe('api-gateway');
    expect(result.uptime).toBeGreaterThanOrEqual(0);
    expect(result.timestamp).toBeDefined();
  });
});