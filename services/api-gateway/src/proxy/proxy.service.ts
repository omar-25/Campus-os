import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { ServerResponse } from 'node:http';

@Injectable()
export class ProxyService {
  constructor(
    private readonly configService: ConfigService,
  ) {}

  createProxy(serviceName: string, envKey: string, prefix: string) {
    const target = this.configService.getOrThrow<string>(envKey);

    return createProxyMiddleware({
      target,
      changeOrigin: true,
      proxyTimeout: 10000,
      // Express strips the mount path (/api/auth), so put the service prefix back.
      pathRewrite: (path) => `/${prefix}${path}`,

      on: {
        error: (err, req, res) => {
          if (res instanceof ServerResponse && !res.headersSent) {
            res.writeHead(503, {
              'Content-Type': 'application/json',
            });

            res.end(
              JSON.stringify({
                statusCode: 503,
                error: 'Service Unavailable',
                message: `${serviceName} service is unavailable`,
              }),
            );
          }
        },
      },
    });
  }
}