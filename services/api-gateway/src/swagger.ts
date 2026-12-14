import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { ProxyService } from './proxy/proxy.service.js';

const services = [
  { name: 'Auth', envKey: 'AUTH_SERVICE_URL', prefix: 'auth' },
  { name: 'Chat', envKey: 'CHAT_SERVICE_URL', prefix: 'chat' },
  { name: 'Help Hub', envKey: 'HELP_SERVICE_URL', prefix: 'help' },
];

// One docs page for every service, at /api/docs. To add a service, list it above.
// Call this before the authenticated proxies so the docs need no token.
export function setupSwagger(
  app: INestApplication,
  proxyService: ProxyService,
): void {
  if (process.env.NODE_ENV === 'production') return;

  for (const { name, envKey, prefix } of services) {
    app.use(
      `/api/${prefix}/docs-json`,
      proxyService.createProxy(name, envKey, `${prefix}/docs-json`),
    );
  }

  const config = new DocumentBuilder()
    .setTitle('Campus OS API Gateway')
    .setVersion('1.0')
    .build();

  SwaggerModule.setup(
    'api/docs',
    app,
    () => SwaggerModule.createDocument(app, config),
    {
      explorer: true,
      swaggerOptions: {
        persistAuthorization: true,
        urls: [
          ...services.map(({ name, prefix }) => ({
            name,
            url: `/api/${prefix}/docs-json`,
          })),
          { name: 'Gateway', url: '/api/docs-json' },
        ],
      },
    },
  );
}
