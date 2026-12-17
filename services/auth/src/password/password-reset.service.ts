import { GoneException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';
import { AccountMailer } from '../mail/account-mailer.js';
import { OneTimeCodes, type CodeSent } from '../codes/one-time-codes.js';
import { UsersService, type SafeUser } from '../users/users.service.js';
import { PasswordResetRepository } from './password-reset.repository.js';

const SALT_ROUNDS = 10;
const TOKEN_TTL_MINUTES = 10;

export interface ResetStarted extends CodeSent {
  resetId: string;
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly resets: PasswordResetRepository,
    private readonly users: UsersService,
    private readonly mailer: AccountMailer,
    private readonly codes: OneTimeCodes,
  ) {}

  async start(rawEmail: string): Promise<ResetStarted> {
    const email = rawEmail.trim().toLowerCase();
    const user = await this.users.findByEmailForLogin(email);
    if (!user) throw new NotFoundException('No account uses this email.');
    this.codes.checkCooldown(await this.resets.lastSentTo(email));

    const { code, fields } = this.codes.issue();
    const reset = await this.resets.create({
      resetId: randomBytes(24).toString('base64url'),
      userId: user.id,
      email,
      name: user.name,
      ...fields,
    });
    try {
      await this.mailer.sendResetCode(email, user.name, code);
    } catch (err) {
      await this.resets.deleteByResetId(reset.resetId);
      throw this.codes.sendFailed(this.logger, err);
    }
    return { resetId: reset.resetId, ...this.codes.sent(email, fields.sentAt) };
  }

  async resend(resetId: string): Promise<ResetStarted> {
    const reset = await this.find(resetId);
    this.codes.checkCooldown(await this.resets.lastSentTo(reset.email));

    const { code, fields } = this.codes.issue();
    try {
      await this.mailer.sendResetCode(reset.email, reset.name, code);
    } catch (err) {
      throw this.codes.sendFailed(this.logger, err);
    }
    await this.resets.replaceCode(resetId, fields);
    return { resetId, ...this.codes.sent(reset.email, fields.sentAt) };
  }

  async verify(resetId: string, code: string): Promise<{ resetToken: string }> {
    const reset = await this.find(resetId);
    const attempts = await this.resets.addAttempt(resetId);
    this.codes.check(reset, code, attempts);

    const resetToken = randomBytes(32).toString('base64url');
    await this.resets.setToken(
      resetId,
      sha256(resetToken),
      new Date(Date.now() + TOKEN_TTL_MINUTES * 60_000),
    );
    return { resetToken };
  }

  async reset(resetToken: string, password: string): Promise<SafeUser> {
    const reset = await this.resets.findByTokenHash(sha256(resetToken));
    if (!reset?.tokenExpiresAt || reset.tokenExpiresAt.getTime() < Date.now()) {
      throw new GoneException('This reset has expired. Start again.');
    }
    const user = await this.users.update(reset.userId, {
      password: await bcrypt.hash(password, SALT_ROUNDS),
    });
    await this.resets.deleteAllForUser(reset.userId);
    return user;
  }

  private async find(resetId: string) {
    const reset = await this.resets.findByResetId(resetId);
    if (!reset) throw new NotFoundException('This reset has expired. Start again.');
    return reset;
  }
}
