import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BrevoMailSender } from './adapters/brevo.mail-sender.js';
import { ConsoleMailSender } from './adapters/console.mail-sender.js';
import { MailjetMailSender } from './adapters/mailjet.mail-sender.js';
import { SmtpMailSender } from './adapters/smtp.mail-sender.js';
import { MAIL_SENDER, parseAddress, type MailSender } from './mail-sender.js';

export const MAIL_PROVIDERS = ['brevo', 'mailjet', 'smtp', 'console'] as const;
export type MailProvider = (typeof MAIL_PROVIDERS)[number];

export function createMailSender(config: ConfigService): MailSender {
  const provider: string = (config.get<string>('MAIL_PROVIDER') ?? 'console')
    .trim()
    .toLowerCase();
  const from = () => parseAddress(config.getOrThrow<string>('MAIL_FROM'));

  switch (provider) {
    case 'brevo':
      return new BrevoMailSender(config.getOrThrow<string>('BREVO_API_KEY'), from());
    case 'mailjet':
      return new MailjetMailSender(
        config.getOrThrow<string>('MAILJET_API_KEY'),
        config.getOrThrow<string>('MAILJET_SECRET_KEY'),
        from(),
      );
    case 'smtp':
      return new SmtpMailSender(config.getOrThrow<string>('SMTP_URL'), from());
    case 'console':
      new Logger('Mail').warn('MAIL_PROVIDER is console: emails are written to this log.');
      return new ConsoleMailSender();
    default:
      throw new Error(
        `MAIL_PROVIDER "${provider}" is not one of: ${MAIL_PROVIDERS.join(', ')}`,
      );
  }
}

@Module({
  providers: [
    {
      provide: MAIL_SENDER,
      inject: [ConfigService],
      useFactory: createMailSender,
    },
  ],
  exports: [MAIL_SENDER],
})
export class MailModule {}
