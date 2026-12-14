import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service.js';
import { UserRole } from '../users/users.schema.js';

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const token = request.headers.authorization?.match(/^Bearer +(\S+)$/i)?.[1];
    if (!token) throw new UnauthorizedException('Bearer token is required');

    let payload: { sub?: unknown };
    try {
      payload = await this.jwtService.verifyAsync(token, {
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
    if (typeof payload.sub !== 'string') {
      throw new UnauthorizedException('Invalid token payload');
    }

    // Read the roles from the database, not the token: a removed admin's old
    // token stays valid until it expires.
    const user = await this.usersService.findActiveUser(payload.sub);
    if (!user) throw new UnauthorizedException('User no longer exists');
    if (!user.roles.includes(UserRole.ADMIN)) {
      throw new ForbiddenException('Admins only');
    }

    request.user = { sub: user.id, roles: user.roles };
    return true;
  }
}
