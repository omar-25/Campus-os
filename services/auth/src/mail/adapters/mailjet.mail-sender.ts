import type { MailAddress, MailMessage, MailSender } from '../mail-sender.js';

const ENDPOINT = 'https://api.mailjet.com/v3.1/send';
const TIMEOUT_MS = 10_000;

interface MailjetResponse {
  ErrorMessage?: string;
  Messages?: {
    Status: string;
    Errors?: { ErrorMessage: string }[];
  }[];
}

export class MailjetMailSender implements MailSender {
  private readonly authorization: string;

  constructor(
    apiKey: string,
    secretKey: string,
    private readonly from: MailAddress,
  ) {
    this.authorization = `Basic ${Buffer.from(`${apiKey}:${secretKey}`).toString('base64')}`;
  }

  async send({ to, subject, text, html }: MailMessage): Promise<void> {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        authorization: this.authorization,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        Messages: [
          {
            From: { Email: this.from.email, Name: this.from.name },
            To: [{ Email: to.email, Name: to.name }],
            Subject: subject,
            TextPart: text,
            HTMLPart: html,
          },
        ],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    const body = (await response.json().catch(() => null)) as MailjetResponse | null;
    const result = body?.Messages?.[0];
    if (response.ok && result?.Status === 'success') return;

    const reason =
      result?.Errors?.map((e) => e.ErrorMessage).join('; ') ||
      body?.ErrorMessage ||
      response.statusText;
    throw new Error(`Mailjet refused the email (${response.status}): ${reason}`);
  }
}
