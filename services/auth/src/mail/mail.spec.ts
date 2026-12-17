import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrevoMailSender } from './adapters/brevo.mail-sender.js';
import { ConsoleMailSender } from './adapters/console.mail-sender.js';
import { MailjetMailSender } from './adapters/mailjet.mail-sender.js';
import { SmtpMailSender } from './adapters/smtp.mail-sender.js';
import { formatAddress, parseAddress, type MailMessage } from './mail-sender.js';
import { createMailSender } from './mail.module.js';

const config = (values: Record<string, string>) =>
  new ConfigService(values);

const message: MailMessage = {
  to: { email: 'sara@cu.edu.eg', name: 'Sara Ali' },
  subject: '123456 is your Campus OS code',
  text: 'Your code is 123456.',
  html: '<p>123456</p>',
};

afterEach(() => vi.unstubAllGlobals());

describe('createMailSender', () => {
  it('uses the console when no provider is set', () => {
    expect(createMailSender(config({}))).toBeInstanceOf(ConsoleMailSender);
  });

  it('picks the adapter named by MAIL_PROVIDER', () => {
    const from = { MAIL_FROM: 'Campus OS <no-reply@campus.test>' };
    expect(
      createMailSender(config({ ...from, MAIL_PROVIDER: 'Brevo', BREVO_API_KEY: 'k' })),
    ).toBeInstanceOf(BrevoMailSender);
    expect(
      createMailSender(
        config({ ...from, MAIL_PROVIDER: 'mailjet', MAILJET_API_KEY: 'k', MAILJET_SECRET_KEY: 's' }),
      ),
    ).toBeInstanceOf(MailjetMailSender);
    expect(
      createMailSender(
        config({ ...from, MAIL_PROVIDER: 'smtp', SMTP_URL: 'smtp://u:p@localhost:587' }),
      ),
    ).toBeInstanceOf(SmtpMailSender);
  });

  it('fails at startup when the provider is missing a setting', () => {
    expect(() =>
      createMailSender(config({ MAIL_PROVIDER: 'brevo', MAIL_FROM: 'a@b.c' })),
    ).toThrow(/BREVO_API_KEY/);
    expect(() =>
      createMailSender(config({ MAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'k' })),
    ).toThrow(/MAIL_FROM/);
    expect(() =>
      createMailSender(
        config({ MAIL_PROVIDER: 'mailjet', MAILJET_API_KEY: 'k', MAIL_FROM: 'a@b.c' }),
      ),
    ).toThrow(/MAILJET_SECRET_KEY/);
    expect(() => createMailSender(config({ MAIL_PROVIDER: 'pigeon' }))).toThrow(
      /brevo, mailjet, smtp, console/,
    );
  });
});

describe('BrevoMailSender', () => {
  it('posts the message to the Brevo API with the key', async () => {
    const fetch = vi.fn(async () => new Response('{"messageId":"m1"}', { status: 201 }));
    vi.stubGlobal('fetch', fetch);
    await new BrevoMailSender('secret-key', { name: 'Campus OS', email: 'no-reply@campus.test' }).send(message);

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.headers).toMatchObject({ 'api-key': 'secret-key' });
    expect(JSON.parse(init.body as string)).toEqual({
      sender: { name: 'Campus OS', email: 'no-reply@campus.test' },
      to: [{ email: 'sara@cu.edu.eg', name: 'Sara Ali' }],
      subject: message.subject,
      textContent: message.text,
      htmlContent: message.html,
    });
  });

  it('throws with Brevo’s reason when the email is refused', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"message":"sender not valid"}', { status: 400 })),
    );
    await expect(
      new BrevoMailSender('k', { email: 'x@y.z' }).send(message),
    ).rejects.toThrow('Brevo refused the email (400): sender not valid');
  });
});

describe('MailjetMailSender', () => {
  const sender = () =>
    new MailjetMailSender('key', 'secret', { name: 'Campus OS', email: 'no-reply@campus.test' });

  it('posts the message with the key pair as basic auth', async () => {
    const fetch = vi.fn(
      async () =>
        new Response('{"Messages":[{"Status":"success"}]}', { status: 200 }),
    );
    vi.stubGlobal('fetch', fetch);
    await sender().send(message);

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.mailjet.com/v3.1/send');
    expect(init.headers).toMatchObject({
      authorization: `Basic ${Buffer.from('key:secret').toString('base64')}`,
    });
    expect(JSON.parse(init.body as string)).toEqual({
      Messages: [
        {
          From: { Email: 'no-reply@campus.test', Name: 'Campus OS' },
          To: [{ Email: 'sara@cu.edu.eg', Name: 'Sara Ali' }],
          Subject: message.subject,
          TextPart: message.text,
          HTMLPart: message.html,
        },
      ],
    });
  });

  it('throws with Mailjet’s reason when a message fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            '{"Messages":[{"Status":"error","Errors":[{"ErrorMessage":"Sender not validated"}]}]}',
            { status: 400 },
          ),
      ),
    );
    await expect(sender().send(message)).rejects.toThrow(
      'Mailjet refused the email (400): Sender not validated',
    );
  });

  it('reports a rejected key pair', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"ErrorMessage":"API key authentication/authorization failure"}', { status: 401 })),
    );
    await expect(sender().send(message)).rejects.toThrow(/401.*authentication/);
  });
});

describe('addresses', () => {
  it('reads and writes "Name <email>"', () => {
    expect(parseAddress('Campus OS <no-reply@campus.test>')).toEqual({
      name: 'Campus OS',
      email: 'no-reply@campus.test',
    });
    expect(parseAddress('"Campus OS" <a@b.c>')).toEqual({ name: 'Campus OS', email: 'a@b.c' });
    expect(parseAddress(' a@b.c ')).toEqual({ email: 'a@b.c' });
    expect(formatAddress({ name: 'Sara "S" Ali', email: 'a@b.c' })).toBe('"Sara S Ali" <a@b.c>');
  });
});
