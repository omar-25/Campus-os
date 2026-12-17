import { ValidateBy, type ValidationOptions } from 'class-validator';

const DEFAULT_DOMAINS = 'edu,edu.eg';

export function allowedEmailDomains(): string[] {
  return (process.env.ALLOWED_EMAIL_DOMAINS || DEFAULT_DOMAINS)
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^[.@]+/, ''))
    .filter(Boolean);
}

export function isUniversityEmail(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const at = value.lastIndexOf('@');
  if (at < 1) return false;
  const domain = value.slice(at + 1).trim().toLowerCase();
  return allowedEmailDomains().some(
    (allowed) => domain === allowed || domain.endsWith(`.${allowed}`),
  );
}

export function IsUniversityEmail(options?: ValidationOptions) {
  return ValidateBy(
    {
      name: 'isUniversityEmail',
      validator: {
        validate: isUniversityEmail,
        defaultMessage: () =>
          `Use your university email (ending in ${allowedEmailDomains()
            .map((d) => `.${d}`)
            .join(' or ')}).`,
      },
    },
    options,
  );
}
