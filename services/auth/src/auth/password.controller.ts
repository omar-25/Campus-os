import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PasswordResetService } from '../password/password-reset.service.js';
import { AuthService } from './auth.service.js';
import {
  ForgotPasswordDto,
  ResendResetCodeDto,
  ResetPasswordDto,
  VerifyResetCodeDto,
} from './DTO/password-reset.dto.js';

@ApiTags('auth')
@Controller('auth/password')
export class PasswordController {
  constructor(
    private readonly resets: PasswordResetService,
    private readonly authService: AuthService,
  ) {}

  @Post('forgot')
  @HttpCode(202)
  @ApiOperation({ summary: 'Email a 6-digit code for resetting the password.' })
  forgot(@Body() dto: ForgotPasswordDto) {
    return this.resets.start(dto.email);
  }

  @Post('resend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Email a new reset code (at most once a minute).' })
  resend(@Body() dto: ResendResetCodeDto) {
    return this.resets.resend(dto.resetId);
  }

  @Post('verify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Check the code; returns a one-time token for /reset.' })
  verify(@Body() dto: VerifyResetCodeDto) {
    return this.resets.verify(dto.resetId, dto.code);
  }

  @Post('reset')
  @HttpCode(200)
  @ApiOperation({ summary: 'Set the new password and sign in.' })
  async reset(@Body() dto: ResetPasswordDto) {
    const user = await this.resets.reset(dto.resetToken, dto.password);
    return this.authService.session(user);
  }
}
