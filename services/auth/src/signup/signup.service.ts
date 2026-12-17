import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { UsersService, type SafeUser } from '../users/users.service.js';
import type { SignupDto } from '../auth/DTO/signup.dto.js';
import { AccountMailer } from '../mail/account-mailer.js';
import { OneTimeCodes, type CodeSent } from '../codes/one-time-codes.js';
import { PendingSignupRepository } from './pending-signup.repository.js';

const SALT_ROUNDS = 10;

export interface SignupStarted extends CodeSent {
  signupId: string;
}

@Injectable()
export class SignupService {
  private readonly logger = new Logger(SignupService.name);

  constructor(
    private readonly pending: PendingSignupRepository,
    private readonly users: UsersService,
    private readonly mailer: AccountMailer,
    private readonly codes: OneTimeCodes,
  ) {}

  async start(dto: SignupDto): Promise<SignupStarted> {
    const email = dto.email.trim().toLowerCase();
    if (await this.users.findByEmailForLogin(email)) {
      throw new ConflictException('Email already registered');
    }
    this.codes.checkCooldown(await this.pending.lastSentTo(email));

    const { code, fields } = this.codes.issue();
    const signup = await this.pending.create({
      signupId: randomBytes(24).toString('base64url'),
      email,
      name: dto.name.trim(),
      password: await bcrypt.hash(dto.password, SALT_ROUNDS),
      ...fields,
    });
    try {
      await this.mailer.sendSignupCode(email, signup.name, code);
    } catch (err) {
      await this.pending.deleteBySignupId(signup.signupId);
      throw this.codes.sendFailed(this.logger, err);
    }
    return { signupId: signup.signupId, ...this.codes.sent(email, fields.sentAt) };
  }

  async resend(signupId: string): Promise<SignupStarted> {
    const signup = await this.find(signupId);
    this.codes.checkCooldown(await this.pending.lastSentTo(signup.email));

    const { code, fields } = this.codes.issue();
    try {
      await this.mailer.sendSignupCode(signup.email, signup.name, code);
    } catch (err) {
      throw this.codes.sendFailed(this.logger, err);
    }
    await this.pending.replaceCode(signupId, fields);
    return { signupId, ...this.codes.sent(signup.email, fields.sentAt) };
  }

  async verify(signupId: string, code: string): Promise<SafeUser> {
    const signup = await this.find(signupId);
    const attempts = await this.pending.addAttempt(signupId);
    this.codes.check(signup, code, attempts);

    const user = await this.users.create({
      name: signup.name,
      email: signup.email,
      password: signup.password,
    });
    await this.pending.deleteAllFor(signup.email);
    return user;
  }

  private async find(signupId: string) {
    const signup = await this.pending.findBySignupId(signupId);
    if (!signup) {
      throw new NotFoundException('This signup has expired. Start again.');
    }
    return signup;
  }
}
