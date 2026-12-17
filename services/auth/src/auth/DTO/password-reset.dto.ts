import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Length, Matches, MinLength } from 'class-validator';

export class ForgotPasswordDto {
  @ApiProperty({ example: 'student@university.edu', format: 'email' })
  @IsEmail()
  email!: string;
}

export class ResendResetCodeDto {
  @ApiProperty({ description: 'From the forgot-password response.' })
  @IsString()
  @Length(1, 100)
  resetId!: string;
}

export class VerifyResetCodeDto {
  @ApiProperty({ description: 'From the forgot-password response.' })
  @IsString()
  @Length(1, 100)
  resetId!: string;

  @ApiProperty({ example: '042917', description: 'The 6-digit code from the email.' })
  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code.' })
  code!: string;
}

export class ResetPasswordDto {
  @ApiProperty({ description: 'From the verify response.' })
  @IsString()
  @Length(1, 100)
  resetToken!: string;

  @ApiProperty({ example: 'password123', minLength: 8 })
  @IsString()
  @MinLength(8)
  password!: string;
}
