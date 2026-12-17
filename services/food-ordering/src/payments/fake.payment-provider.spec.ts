import { FakePaymentProvider } from './fake.payment-provider.js';
import {
  InvalidPaymentMethodError,
  InvalidWebhookError,
} from './payment-provider.js';

describe('FakePaymentProvider', () => {
  const provider = new FakePaymentProvider('secret');
  const input = { checkoutId: 'c1', amount: 1000 };

  it('decides the outcome by the test method', async () => {
    await expect(
      provider.start({ ...input, method: 'fake_success' }),
    ).resolves.toMatchObject({
      outcome: 'succeeded',
      reference: expect.stringMatching(/^fake_/),
    });
    await expect(
      provider.start({ ...input, method: 'fake_declined' }),
    ).resolves.toMatchObject({
      outcome: 'failed',
    });
    await expect(
      provider.start({ ...input, method: 'fake_pending' }),
    ).resolves.toMatchObject({
      outcome: 'pending',
    });
    await expect(
      provider.start({ ...input, method: 'toString' }),
    ).rejects.toThrow(InvalidPaymentMethodError);
  });

  it('accepts only webhooks signed with its secret', () => {
    const body = Buffer.from(
      JSON.stringify({ reference: 'r1', outcome: 'succeeded' }),
    );
    expect(
      provider.parseWebhook(body, { 'x-fake-signature': provider.sign(body) }),
    ).toEqual({ reference: 'r1', outcome: 'succeeded' });

    const forged = new FakePaymentProvider('other').sign(body);
    expect(() =>
      provider.parseWebhook(body, { 'x-fake-signature': forged }),
    ).toThrow(InvalidWebhookError);
    expect(() => provider.parseWebhook(body, {})).toThrow(InvalidWebhookError);

    const odd = Buffer.from(
      JSON.stringify({ reference: 'r1', outcome: 'maybe' }),
    );
    expect(() =>
      provider.parseWebhook(odd, { 'x-fake-signature': provider.sign(odd) }),
    ).toThrow(InvalidWebhookError);
  });
});
