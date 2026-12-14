import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { UserRole } from '../../users/users.schema.js';

export class AddRoleDto {
  @ApiProperty({ enum: UserRole, example: UserRole.CLUB_MEMBER })
  @IsEnum(UserRole)
  role!: UserRole;
}
