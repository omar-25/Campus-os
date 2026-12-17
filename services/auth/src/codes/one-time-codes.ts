import {
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  type Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

export const CODE_LENGTH = 6;
export const CODE_TTL_MINUTES = 10;
export const RESEND_COOLDOWN_SECONDS = 60;
export const MAX_ATTEMPTS = 5;

export interface CodeFields {
  codeHash: string;
  codeExpiresAt: Date;
  sentAt: Date;
}

export interface CodeSent {
  email: string;
  expiresAt: string;
  resendAt: string;
}

export class TooManyRequests extends HttpException {
  constructor(message: string, retryAfter?: number) {
    super(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        error: 'Too Many Requests',
        message,
        ...(retryAfter !== undefined && { retryAfter }),
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

@Injectable()
export class OneTimeCodes {
  private readonly secret: string;

  constructor(config: ConfigService) {
    this.secret = config.getOrThrow<string>('JWT_SECRET');
  }

  issue(now = new Date()): { code: string; fields: CodeFields } {
    const code = randomInt(0, 10 ** CODE_LENGTH).toString().padStart(CODE_LENGTH, '0');
    return {
      code,
      fields: {
        codeHash: this.hash(code).toString('hex'),
        codeExpiresAt: new Date(now.getTime() + CODE_TTL_MINUTES * 60_000),
        sentAt: now,
      },
    };
  }

  matches(code: string, storedHash: string): boolean {
    const expected = Buffer.from(storedHash, 'hex');
    const actual = this.hash(code);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  checkCooldown(lastSent: Date | null): void {
    if (!lastSent) return;
    const wait = Math.ceil(
      (lastSent.getTime() + RESEND_COOLDOWN_SECONDS * 1000 - Date.now()) / 1000,
    );
    if (wait > 0) {
      throw new TooManyRequests('We just sent a code to this email.', wait);
    }
  }

  check(
    record: { codeHash: string; codeExpiresAt: Date },
    code: string,
    attempts: number,
  ): void {
    if (attempts > MAX_ATTEMPTS) {
      throw new TooManyRequests('Too many wrong codes. Send a new code.');
    }
    if (record.codeExpiresAt.getTime() < Date.now()) {
      throw new HttpException('This code has expired. Send a new one.', HttpStatus.GONE);
    }
    if (!this.matches(code, record.codeHash)) {
      const left = MAX_ATTEMPTS - attempts;
      throw new HttpException(
        left > 0
          ? `That code isn't right. ${left} ${left === 1 ? 'try' : 'tries'} left.`
          : "That code isn't right. Send a new code to try again.",
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  sent(email: string, sentAt: Date): CodeSent {
    return {
      email,
      expiresAt: new Date(sentAt.getTime() + CODE_TTL_MINUTES * 60_000).toISOString(),
      resendAt: new Date(sentAt.getTime() + RESEND_COOLDOWN_SECONDS * 1000).toISOString(),
    };
  }

  sendFailed(logger: Logger, err: unknown): ServiceUnavailableException {
    logger.error(
      `Could not send a code email: ${err instanceof Error ? err.message : String(err)}`,
    );
    return new ServiceUnavailableException(
      "We couldn't send the code email. Try again in a few minutes.",
    );
  }

  private hash(code: string) {
    return createHmac('sha256', this.secret).update(code).digest();
  }
}
