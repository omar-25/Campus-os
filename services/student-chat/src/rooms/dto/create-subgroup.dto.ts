import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsMongoId,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class CreateSubgroupDto {
  @ApiProperty({ maxLength: 100 })
  @IsString()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiProperty({ example: '6b1be725acb2ef41cbdb8c5e' })
  @IsMongoId()
  parentRoomId: string;
}