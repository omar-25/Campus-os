import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsMongoId,
} from 'class-validator';

export const MAX_LOOKUP_IDS = 50;

export class LookupUsersDto {
  @ApiProperty({
    type: String,
    description: `Comma-separated user IDs, at most ${MAX_LOOKUP_IDS}`,
    example: '6b236692e44780739e142b89,6b23669ce44780739e142b8d',
  })
  @Transform(({ value }) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean)
      : value,
  )
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LOOKUP_IDS)
  @ArrayUnique()
  @IsMongoId({ each: true })
  ids!: string[];
}
