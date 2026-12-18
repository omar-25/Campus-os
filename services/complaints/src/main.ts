import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { setupSwagger } from './swagger.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.useGlobalPipes(new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }));
  app.enableShutdownHooks();
  app.setGlobalPrefix('complaints');
  setupSwagger(app);

  await app.listen(
    Number(config.get<string>('COMPLAINTS_PORT', '4020')),
    config.get<string>('COMPLAINTS_HOST', '127.0.0.1'),
  );
}

void bootstrap().catch((error: unknown) => {
  console.error('Complaints service failed to start.', error);
  process.exit(1);
});
