import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

// Serves the OpenAPI JSON only. The API gateway shows it at /api/docs.
export function setupSwagger(app: INestApplication): void {
  if (process.env.NODE_ENV === 'production') return;

  const config = new DocumentBuilder()
    .setTitle('Campus OS Student Chat')
    .setVersion('1.0')
    .addServer('/api', 'API gateway')
    .addBearerAuth()
    .build();

  SwaggerModule.setup(
    'chat/docs',
    app,
    () => SwaggerModule.createDocument(app, config),
    { ui: false, raw: ['json'] },
  );
}
