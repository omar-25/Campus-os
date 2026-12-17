import { setServers } from 'node:dns';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';

async function bootstrap() {
  // Local Atlas SRV DNS workaround, as in the other services.
  if (process.env.NODE_ENV !== 'production') {
    setServers(['8.8.8.8', '8.8.4.4']);
  }

  // rawBody: payment webhooks are verified against the exact bytes sent.
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.enableShutdownHooks();
  configureApp(app);

  const config = app.get(ConfigService);
  const port = Number(config.get<string>('PORT') ?? '4004');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer from 1 to 65535');
  }

  await app.listen(port);
  new Logger('FoodOrdering').log(`Food Ordering listening on port ${port}`);
}

await bootstrap();
