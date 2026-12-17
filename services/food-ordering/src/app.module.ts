import { Controller, Get, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { CatalogModule } from './catalog/catalog.module.js';
import { CheckoutsModule } from './checkouts/checkouts.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { OutboxModule } from './outbox/outbox.module.js';

@Controller()
class StatusController {
  @Get()
  status(): string {
    return 'Campus OS Food Ordering';
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env', cache: true }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('MONGODB_URI'),
        dbName: 'food_db',
        serverSelectionTimeoutMS: 10000,
        retryAttempts: 1,
      }),
    }),
    CatalogModule,
    OrdersModule,
    CheckoutsModule,
    OutboxModule,
  ],
  controllers: [StatusController],
})
export class AppModule {}
