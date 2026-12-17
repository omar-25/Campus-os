import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

export function setupSwagger(app: INestApplication): void {
  if (process.env.NODE_ENV === "production") return;

  const config = new DocumentBuilder()
    .setTitle("Campus OS Deadline Tracker")
    .setVersion("1.0")
    .addServer("/api", "API gateway")
    .addBearerAuth()
    .build();

  SwaggerModule.setup(
    "deadlines/docs",
    app,
    () => SwaggerModule.createDocument(app, config),
    { ui: false, raw: ["json"] },
  );
}
