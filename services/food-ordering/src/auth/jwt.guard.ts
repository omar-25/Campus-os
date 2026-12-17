import {
  createParamDecorator,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

/** Role names issued by the auth service (UserRole in services/auth). */
export enum Role {
  STUDENT = 'student',
  RESTAURANT_STAFF = 'restaurant_staff',
  ADMIN = 'admin',
}

export interface AuthenticatedUser {
  sub: string;
  roles: string[];
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

function isRoleList(roles: unknown): roles is string[] {
  return (
    Array.isArray(roles) &&
    roles.length > 0 &&
    roles.every((role) => typeof role === 'string' && role.trim())
  );
}

/**
 * Verifies the Bearer token itself. The gateway checks it too, but this
 * service must not trust a request just because it arrived.
 */
@Injectable()
export class JwtGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = request.headers.authorization?.match(/^Bearer +(\S+)$/i)?.[1];
    if (!token) {
      throw new UnauthorizedException('Bearer token is required');
    }

    let payload: { sub?: unknown; roles?: unknown; exp?: unknown };
    try {
      payload = await this.jwtService.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    if (
      typeof payload?.sub !== 'string' ||
      !payload.sub.trim() ||
      !isRoleList(payload.roles) ||
      typeof payload.exp !== 'number'
    ) {
      throw new UnauthorizedException('Invalid token payload');
    }

    request.user = { sub: payload.sub, roles: payload.roles };
    return true;
  }
}

const ROLES_KEY = 'food:roles';

/** Allows the route for users holding any of these roles. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required?.length) return true;

    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    return required.some((role) => user?.roles.includes(role)) ?? false;
  }
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user!,
);

export function isAdmin(user: AuthenticatedUser): boolean {
  return user.roles.includes(Role.ADMIN);
}
