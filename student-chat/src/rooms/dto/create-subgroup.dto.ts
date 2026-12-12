import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsMongoId,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class CreateSubgroupDto {
  @IsString()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @IsMongoId()
  parentRoomId: string;
}