import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import request from 'supertest';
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
    const proxy = service.createProxy('Chat', 'CHAT_SERVICE_URL', 'chat');

    expect(typeof proxy).toBe('function');
  });

  it('forwards the path with the service prefix', async () => {
    const upstream = createServer((req, res) => res.end(req.url));
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const { port } = upstream.address() as AddressInfo;
    const proxy = new ProxyService(
      new ConfigService({ AUTH_SERVICE_URL: `http://127.0.0.1:${port}` }),
    ).createProxy('Auth', 'AUTH_SERVICE_URL', 'auth');
    const gateway = express().use('/api/auth', proxy);

    try {
      const response = await request(gateway).get('/api/auth/login?next=1');
      expect(response.text).toBe('/auth/login?next=1');
    } finally {
      upstream.closeAllConnections();
      upstream.close();
    }
  });
});