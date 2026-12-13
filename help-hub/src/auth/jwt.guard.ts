import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

export interface AuthenticatedUser {
  sub: string;
  role: string;
}

export function canDeleteContent(
  user: AuthenticatedUser,
  authorId: string,
): boolean {
  return (
    user.role === 'admin' || (user.role === 'student' && user.sub === authorId)
  );
}

export const studentOnly: CanActivate = {
  canActivate(context: ExecutionContext) {
    const { user } = context
      .switchToHttp()
      .getRequest<{ user?: AuthenticatedUser }>();
    return user?.role === 'student';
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

    let payload: { sub?: unknown; role?: unknown; exp?: unknown };
    try {
      payload = await this.jwtService.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    if (
      typeof payload?.sub !== 'string' ||
      !payload.sub.trim() ||
      typeof payload.role !== 'string' ||
      !payload.role.trim() ||
      typeof payload.exp !== 'number' ||
      !Number.isFinite(payload.exp)
    ) {
      throw new UnauthorizedException('Invalid token payload');
    }

    request.user = { sub: payload.sub, role: payload.role };
    return true;
  }
}
