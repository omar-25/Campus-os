import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { REPLY_BODY_MAX_LENGTH } from '../schemas/reply.schema.js';

export class CreateReplyDto {
  @ApiProperty({ maxLength: REPLY_BODY_MAX_LENGTH })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(REPLY_BODY_MAX_LENGTH)
  body: string;
}
