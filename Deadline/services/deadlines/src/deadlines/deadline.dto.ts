import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsISO8601, IsString, Length, Matches } from 'class-validator';
import { deadlineKinds } from './deadline.schema';
import type { DeadlineKind } from './deadline.schema';

export class SaveDeadlineDto {
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @Length(1, 120)
  title!: string;

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @Length(1, 120)
  course!: string;

  @IsIn(deadlineKinds)
  kind!: DeadlineKind;

  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/, {
    message: 'Include a due time and time zone.',
  })
  dueAt!: string;
}

export class SetCompletionDto {
  @IsBoolean()
  completed!: boolean;
}
