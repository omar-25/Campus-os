import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ProxyModule } from './proxy/proxy.module.js';
import { AuthModule } from './auth/auth.module.js';
import { JwtMiddleware } from './auth/jwt.middleware.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [() => ({
        DEADLINES_SERVICE_URL: 'http://localhost:4010',
        COMPLAINTS_SERVICE_URL: 'http://127.0.0.1:4020',
      })],
    }),
    ProxyModule,
    AuthModule,
  ],
  controllers: [AppController],
  providers: [AppService, JwtMiddleware],
})
export class AppModule {}
