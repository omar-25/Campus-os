import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import {
  PendingSignup,
  PendingSignupSchema,
} from '../signup/pending-signup.schema.js';
import { PendingSignupRepository } from '../signup/pending-signup.repository.js';
import { MailModule } from '../mail/mail.module.js';
import { AccountMailer } from '../mail/account-mailer.js';
import { OneTimeCodes } from '../codes/one-time-codes.js';
import {
  PasswordReset,
  PasswordResetSchema,
} from '../password/password-reset.schema.js';
import { PasswordResetRepository } from '../password/password-reset.repository.js';
import { PasswordResetService } from '../password/password-reset.service.js';
import { PasswordController } from './password.controller.js';
import { SignupService } from '../signup/signup.service.js';
import { UsersModule } from '../users/users.module.js';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { AdminGuard } from './admin.guard.js';
import { RolesController } from './roles.controller.js';
import { UsersController } from './users.controller.js';

@Module({
  imports: [
    UsersModule,
    MailModule,
    MongooseModule.forFeature([
      { name: PendingSignup.name, schema: PendingSignupSchema },
      { name: PasswordReset.name, schema: PasswordResetSchema },
    ]),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: config.get<string>('JWT_EXPIRES_IN') ?? '1h',
        } as any,
      }),
    }),
  ],
  providers: [
    AuthService,
    AdminGuard,
    SignupService,
    PendingSignupRepository,
    AccountMailer,
    OneTimeCodes,
    PasswordResetService,
    PasswordResetRepository,
  ],
  controllers: [
    AuthController,
    PasswordController,
    RolesController,
    UsersController,
  ],
})
export class AuthModule {}