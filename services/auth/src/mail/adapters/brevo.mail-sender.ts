import type { MailAddress, MailMessage, MailSender } from '../mail-sender.js';

const ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 10_000;

export class BrevoMailSender implements MailSender {
  constructor(
    private readonly apiKey: string,
    private readonly from: MailAddress,
  ) {}

  async send({ to, subject, text, html }: MailMessage): Promise<void> {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'api-key': this.apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: this.from,
        to: [to],
        subject,
        textContent: text,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(
        `Brevo refused the email (${response.status}): ${body?.message ?? response.statusText}`,
      );
    }
  }
}
