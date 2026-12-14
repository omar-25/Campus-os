import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  HttpCode,
  Param,
  ParseEnumPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { UserRole } from '../users/users.schema.js';
import { UsersService } from '../users/users.service.js';
import { AdminGuard } from './admin.guard.js';
import { AddRoleDto } from './DTO/add-role.dto.js';

@ApiTags('roles')
@ApiBearerAuth()
@Controller('auth/users/:userId/roles')
@UseGuards(AdminGuard)
export class RolesController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Give a user a role (admin only)' })
  addRole(@Param('userId') userId: string, @Body() dto: AddRoleDto) {
    return this.usersService.addRole(userId, dto.role);
  }

  @Delete(':role')
  @ApiOperation({ summary: 'Remove a role from a user (admin only)' })
  @ApiParam({ name: 'role', enum: UserRole })
  removeRole(
    @Param('userId') userId: string,
    @Param('role', new ParseEnumPipe(UserRole)) role: UserRole,
    @Req() request: { user: { sub: string } },
  ) {
    // Keeps at least one admin in the system. IDs are hex, so ignore case.
    if (
      role === UserRole.ADMIN &&
      userId.toLowerCase() === request.user.sub.toLowerCase()
    ) {
      throw new ForbiddenException('You cannot remove your own admin role');
    }
    return this.usersService.removeRole(userId, role);
  }
}
