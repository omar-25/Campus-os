import { Logger } from '@nestjs/common';
import type { MailMessage, MailSender } from '../mail-sender.js';

export class ConsoleMailSender implements MailSender {
  private readonly logger = new Logger('Mail');

  async send({ to, subject, text }: MailMessage): Promise<void> {
    this.logger.log(`To ${to.email}: ${subject}\n${text}`);
  }
}
