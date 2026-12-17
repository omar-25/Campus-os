export interface MailSender {
  send(message: MailMessage): Promise<void>;
}

export interface MailMessage {
  to: MailAddress;
  subject: string;
  text: string;
  html: string;
}

export interface MailAddress {
  email: string;
  name?: string;
}

export const MAIL_SENDER = Symbol('MAIL_SENDER');

export function parseAddress(value: string): MailAddress {
  const match = /^\s*(.*?)\s*<\s*([^>]+?)\s*>\s*$/.exec(value);
  if (match) {
    const name = match[1].replace(/^"|"$/g, '');
    return name ? { name, email: match[2] } : { email: match[2] };
  }
  return { email: value.trim() };
}

export function formatAddress({ name, email }: MailAddress): string {
  return name ? `"${name.replace(/"/g, '')}" <${email}>` : email;
}
