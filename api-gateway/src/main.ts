import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { ProxyService } from './proxy/proxy.service.js';
import { JwtMiddleware } from './auth/jwt.middleware.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const configService = app.get(ConfigService);
  const proxyService = app.get(ProxyService);
  const jwtMiddleware = app.get(JwtMiddleware);

  app.enableCors({
    origin: configService.getOrThrow<string>('FRONTEND_URL'),
    credentials: true,
  });

  app.setGlobalPrefix('api');

  const authenticate = jwtMiddleware.use.bind(jwtMiddleware);

  app.use(
    '/api/auth',
    proxyService.createProxy('Auth', 'AUTH_SERVICE_URL'),
  );

  app.use(
    '/api/chat',
    authenticate,
    proxyService.createProxy('Chat', 'CHAT_SERVICE_URL'),
  );

  app.use(
    '/api/help',
    authenticate,
    proxyService.createProxy('Help Hub', 'HELP_SERVICE_URL'),
  );

  const port = Number(configService.get('PORT') ?? 4000);

  await app.listen(port);

  console.log(`API Gateway running on http://localhost:${port}/api`);
}

bootstrap();