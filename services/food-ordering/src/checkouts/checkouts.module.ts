import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CommonModule } from '../common/common.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { Checkout, CheckoutSchema } from './checkout.schema.js';
import {
  CheckoutsController,
  PaymentWebhookController,
} from './checkouts.controller.js';
import { CheckoutsRepository } from './checkouts.repository.js';
import { CheckoutsService } from './checkouts.service.js';

@Module({
  imports: [
    AuthModule,
    CatalogModule,
    CommonModule,
    OrdersModule,
    PaymentsModule,
    MongooseModule.forFeature([
      { name: Checkout.name, schema: CheckoutSchema },
    ]),
  ],
  controllers: [CheckoutsController, PaymentWebhookController],
  providers: [CheckoutsService, CheckoutsRepository],
})
export class CheckoutsModule {}
