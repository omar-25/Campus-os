import { Inject, Injectable } from '@nestjs/common';
import { CODE_TTL_MINUTES } from '../codes/one-time-codes.js';
import { MAIL_SENDER, type MailSender } from './mail-sender.js';

@Injectable()
export class AccountMailer {
  constructor(@Inject(MAIL_SENDER) private readonly mail: MailSender) {}

  sendSignupCode(to: string, name: string, code: string) {
    return this.sendCode(to, name, code, {
      purpose: 'Use it to finish creating your account.',
      ignore: "If you didn't try to create an account, you can ignore this email.",
    });
  }

  sendResetCode(to: string, name: string, code: string) {
    return this.sendCode(to, name, code, {
      purpose: 'Use it to choose a new password.',
      ignore:
        "If you didn't ask to reset your password, you can ignore this email. Your password stays the same.",
    });
  }

  private async sendCode(
    to: string,
    name: string,
    code: string,
    words: { purpose: string; ignore: string },
  ) {
    const first = name.split(' ')[0];
    await this.mail.send({
      to: { email: to, name },
      subject: `${code} is your Campus OS code`,
      text: [
        `Hi ${first},`,
        '',
        `Your Campus OS code is ${code}. ${words.purpose} It works for ${CODE_TTL_MINUTES} minutes.`,
        '',
        words.ignore,
      ].join('\n'),
      html: `
        <div style="font-family:system-ui,sans-serif;color:#0f172a;max-width:420px">
          <p>Hi ${escapeHtml(first)},</p>
          <p>Your Campus OS code is</p>
          <p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:8px 0 16px">${code}</p>
          <p>${words.purpose} It works for ${CODE_TTL_MINUTES} minutes.</p>
          <p style="color:#475569">${escapeHtml(words.ignore)}</p>
        </div>`,
    });
  }
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
