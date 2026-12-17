import "reflect-metadata";
import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import { setupSwagger } from "./swagger.js";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.enableShutdownHooks();
  app.setGlobalPrefix("deadlines");
  setupSwagger(app);

  const host = config.get<string>("DEADLINE_SERVICE_HOST", "127.0.0.1");
  const port = Number(config.get<string>("DEADLINE_SERVICE_PORT", "4010"));
  await app.listen(port, host);
}

void bootstrap().catch((error: unknown) => {
  console.error("Deadline service failed to start.", error);
  process.exit(1);
});
