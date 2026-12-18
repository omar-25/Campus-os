import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { RequestTimingInterceptor } from './common/request-timing.interceptor.js';
import { ComplaintsModule } from './complaints/complaints.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('COMPLAINTS_MONGO_URI'),
        dbName: 'campus_complaints',
        serverSelectionTimeoutMS: 5000,
        retryAttempts: 3,
      }),
    }),
    ComplaintsModule,
  ],
  providers: [{ provide: APP_INTERCEPTOR, useClass: RequestTimingInterceptor }],
})
export class AppModule {}
