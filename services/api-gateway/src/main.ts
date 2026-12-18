import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { ProxyService } from './proxy/proxy.service.js';
import { JwtMiddleware } from './auth/jwt.middleware.js';
import { setupSwagger } from './swagger.js';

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

  setupSwagger(app, proxyService);

  const authenticate = jwtMiddleware.use.bind(jwtMiddleware);

  app.use(
    '/api/auth',
    proxyService.createProxy('Auth', 'AUTH_SERVICE_URL', 'auth'),
  );

  app.use(
    '/api/chat',
    authenticate,
    proxyService.createProxy('Chat', 'CHAT_SERVICE_URL', 'chat'),
  );

  app.use(
    '/api/help',
    authenticate,
    proxyService.createProxy('Help Hub', 'HELP_SERVICE_URL', 'help'),
  );

  app.use(
    '/api/food/payments/webhook',
    proxyService.createProxy('Food', 'FOOD_SERVICE_URL', 'food/payments/webhook'),
  );

  app.use(
    '/api/food',
    authenticate,
    proxyService.createProxy('Food', 'FOOD_SERVICE_URL', 'food'),
  );

  app.use(
    '/api/deadlines',
    authenticate,
    proxyService.createProxy('Deadlines', 'DEADLINES_SERVICE_URL', 'deadlines'),
  );

  app.use(
    '/api/complaints',
    authenticate,
    proxyService.createProxy('Complaints', 'COMPLAINTS_SERVICE_URL', 'complaints'),
  );

  const port = Number(configService.get('PORT') ?? 4000);

  await app.listen(port);

  console.log(`API Gateway running on http://localhost:${port}/api`);
}

bootstrap();
