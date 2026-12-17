import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsMongoId,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

function trim({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateCourseRoomDto {
  @Transform(trim)
  @IsString()
  @MaxLength(32)
  @Matches(/^[A-Z][A-Z0-9-]*$/)
  courseId!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class EditCourseRoomDto {
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class MuteMemberDto {
  @IsBoolean()
  muted!: boolean;
}

export class FindChatAccountDto {
  @Transform(trim)
  @IsEmail()
  email!: string;
}

export class GrantRoomAccessDto {
  @IsMongoId()
  accountId!: string;
}
