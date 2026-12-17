import nodemailer, { type Transporter } from 'nodemailer';
import {
  formatAddress,
  type MailAddress,
  type MailMessage,
  type MailSender,
} from '../mail-sender.js';

export class SmtpMailSender implements MailSender {
  private readonly transport: Transporter;

  constructor(
    url: string,
    private readonly from: MailAddress,
  ) {
    this.transport = nodemailer.createTransport(url);
  }

  async send({ to, subject, text, html }: MailMessage): Promise<void> {
    await this.transport.sendMail({
      from: formatAddress(this.from),
      to: formatAddress(to),
      subject,
      text,
      html,
    });
  }
}
