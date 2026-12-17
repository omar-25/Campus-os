import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';

export class VerifySignupDto {
  @ApiProperty({ description: 'From the signup response.' })
  @IsString()
  @Length(1, 100)
  signupId!: string;

  @ApiProperty({ example: '042917', description: 'The 6-digit code from the email.' })
  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code.' })
  code!: string;
}

export class ResendSignupCodeDto {
  @ApiProperty({ description: 'From the signup response.' })
  @IsString()
  @Length(1, 100)
  signupId!: string;
}
