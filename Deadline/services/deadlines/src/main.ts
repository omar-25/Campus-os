import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.useGlobalPipes(new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }));
  app.enableShutdownHooks();

  const demo = config.get('NODE_ENV') === 'development' && config.get('DEADLINE_DEMO_MODE') === 'true';
  const host = demo ? '127.0.0.1' : config.get<string>('DEADLINE_SERVICE_HOST', '127.0.0.1');
  const port = Number(config.get<string>('DEADLINE_SERVICE_PORT', '4010'));
  await app.listen(port, host);
}

void bootstrap().catch((error: unknown) => {
  console.error('Deadline service failed to start.', error);
  process.exit(1);
});
