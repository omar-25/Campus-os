import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Length, Matches, ValidateIf } from 'class-validator';
import { complaintCategories } from './complaint.schema.js';
import type { ComplaintCategory, ComplaintStatus } from './complaint.schema.js';

const trimText = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const nextStatuses = ['in_progress', 'resolved'] as const satisfies readonly ComplaintStatus[];

export type NextComplaintStatus = (typeof nextStatuses)[number];

export class CreateComplaintDto {
  @Transform(trimText)
  @IsString()
  @Length(1, 120)
  subject!: string;

  @Transform(trimText)
  @IsString()
  @Length(1, 5000)
  description!: string;

  @IsIn(complaintCategories)
  category!: ComplaintCategory;

  @ValidateIf((input: CreateComplaintDto) => input.category === 'courses')
  @Transform(trimText)
  @IsString({ message: 'A course code is required for Courses complaints.' })
  @Length(1, 32)
  courseCode?: string;

  @IsBoolean()
  anonymous = false;
}

export class ReplyToComplaintDto {
  @Transform(trimText)
  @IsString()
  @Length(1, 5000)
  message!: string;
}

export class UpdateComplaintStatusDto {
  @IsIn(nextStatuses)
  status!: NextComplaintStatus;
}

export class WatchComplaintsDto {
  @IsOptional()
  @Matches(/^[0-9a-f]{64}$/)
  revision?: string;
}
