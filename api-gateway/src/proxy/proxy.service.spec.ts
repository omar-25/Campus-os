import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ProxyService } from './proxy.service.js';

describe('ProxyService', () => {
  let service: ProxyService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProxyService,
        {
          provide: ConfigService,
          useValue: new ConfigService({
            CHAT_SERVICE_URL: 'http://localhost:4002',
          }),
        },
      ],
    }).compile();

    service = module.get<ProxyService>(ProxyService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should create a proxy middleware', () => {
    const proxy = service.createProxy('Chat', 'CHAT_SERVICE_URL');

    expect(typeof proxy).toBe('function');
  });
});