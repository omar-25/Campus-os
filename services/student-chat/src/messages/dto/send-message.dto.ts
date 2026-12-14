import { ApiProperty } from '@nestjs/swagger';
import {
  IsMongoId,
  IsString,
  IsNotEmpty,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class SendMessageDto {
  @ApiProperty({ example: '6b1be725acb2ef41cbdb8c5e' })
  @IsMongoId()
  roomId: string;

  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsNotEmpty()
  @MaxLength(2000)
  content: string;
}