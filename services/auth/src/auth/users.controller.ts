import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UsersService } from '../users/users.service.js';
import { AdminGuard } from './admin.guard.js';
import { FindUserDto } from './DTO/find-user.dto.js';
import { LookupUsersDto } from './DTO/lookup-users.dto.js';

@ApiTags('users')
@ApiBearerAuth()
@Controller('auth/users')
@UseGuards(AdminGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Find a user by email (admin only)' })
  findByEmail(@Query() query: FindUserDto) {
    return this.usersService.lookupByEmail(query.email);
  }

  @Get('lookup')
  @ApiOperation({
    summary: 'Find users by ID (admin only)',
    description:
      'For services that store user IDs and need to show names, e.g. the ' +
      'staff of a food shop. IDs with no account are left out of the result.',
  })
  findByIds(@Query() query: LookupUsersDto) {
    return this.usersService.lookupByIds(query.ids);
  }
}
