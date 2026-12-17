import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { SignupDto } from './DTO/signup.dto.js';
import { loginDto } from './DTO/login.dto.js';
import { ResendSignupCodeDto, VerifySignupDto } from './DTO/verify-signup.dto.js';
import { SignupService } from '../signup/signup.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly signupService: SignupService,
  ) {}

  @Post('signup')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Start a signup: emails a 6-digit code. No account exists yet.',
  })
  signup(@Body() dto: SignupDto) {
    return this.signupService.start(dto);
  }

  @Post('signup/verify')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create the account with the emailed code and sign in.' })
  async verify(@Body() dto: VerifySignupDto) {
    const user = await this.signupService.verify(dto.signupId, dto.code);
    return this.authService.session(user);
  }

  @Post('signup/resend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Email a new code (at most once a minute).' })
  resend(@Body() dto: ResendSignupCodeDto) {
    return this.signupService.resend(dto.signupId);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body() dto: loginDto) {
    return this.authService.login(dto);
  }
}
