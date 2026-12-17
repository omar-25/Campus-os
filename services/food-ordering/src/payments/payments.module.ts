import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FakePaymentProvider } from './fake.payment-provider.js';
import { PAYMENT_PROVIDER } from './payment-provider.js';
import type { PaymentProvider } from './payment-provider.js';

export const PAYMENT_PROVIDERS = ['fake'] as const;

/** Strategy picked by configuration. Add a real sandbox provider here. */
export function createPaymentProvider(config: ConfigService): PaymentProvider {
  const provider = (config.get<string>('PAYMENT_PROVIDER') ?? 'fake')
    .trim()
    .toLowerCase();

  switch (provider) {
    case 'fake': {
      const secret = config.getOrThrow<string>('FAKE_PAYMENT_WEBHOOK_SECRET');
      if (!secret.trim()) {
        throw new Error('FAKE_PAYMENT_WEBHOOK_SECRET must be set');
      }
      new Logger('Payments').warn('PAYMENT_PROVIDER is fake: no money moves.');
      return new FakePaymentProvider(secret);
    }
    default:
      throw new Error(
        `PAYMENT_PROVIDER "${provider}" is not one of: ${PAYMENT_PROVIDERS.join(', ')}`,
      );
  }
}

@Module({
  providers: [
    {
      provide: PAYMENT_PROVIDER,
      inject: [ConfigService],
      useFactory: createPaymentProvider,
    },
  ],
  exports: [PAYMENT_PROVIDER],
})
export class PaymentsModule {}
