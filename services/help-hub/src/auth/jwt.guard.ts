import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

export interface AuthenticatedUser {
  sub: string;
  roles: string[];
}

function isRoleList(roles: unknown): roles is string[] {
  return (
    Array.isArray(roles) &&
    roles.length > 0 &&
    roles.every((role) => typeof role === 'string' && role.trim())
  );
}

export function canDeleteContent(
  user: AuthenticatedUser,
  authorId: string,
): boolean {
  return (
    user.roles.includes('admin') ||
    (user.roles.includes('student') && user.sub === authorId)
  );
}

export const studentOnly: CanActivate = {
  canActivate(context: ExecutionContext) {
    const { user } = context
      .switchToHttp()
      .getRequest<{ user?: AuthenticatedUser }>();
    return user?.roles.includes('student') ?? false;
  },
};

@Injectable()
export class JwtGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();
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
      typeof payload.exp !== 'number' ||
      !Number.isFinite(payload.exp)
    ) {
      throw new UnauthorizedException('Invalid token payload');
    }

    request.user = { sub: payload.sub, roles: payload.roles };
    return true;
  }
}
