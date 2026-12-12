import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { ValidationPipe } from '@nestjs/common';
import { setServers } from 'node:dns';
import { AppModule } from './app.module.js';

async function bootstrap() {
  // Local DNS workaround
  if (process.env.NODE_ENV !== 'production') {
    setServers(['8.8.8.8', '8.8.4.4']);
  }

  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.enableCors({
    origin: config.getOrThrow<string>('FRONTEND_URL'),
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = Number(config.get('PORT') ?? 4002);

  await app.listen(port);

  console.log(`Student Chat running on http://localhost:${port}`);
}

bootstrap();