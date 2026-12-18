import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

type CampusRole = 'student' | 'admin';
type CampusRequest = Request & { campusUserId: string };

export const Roles = Reflector.createDecorator<readonly CampusRole[]>();

@Injectable()
export class CampusTokenGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<CampusRequest>();
    const token = /^Bearer ([^\s]+)$/i.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException('Sign in to continue.');

    let claims: { sub?: unknown; exp?: unknown; roles?: unknown };
    try {
      claims = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired campus session.');
    }

    if (
      typeof claims.sub !== 'string' || !claims.sub.trim() ||
      typeof claims.exp !== 'number' || !Array.isArray(claims.roles) ||
      !claims.roles.every((role: unknown) => typeof role === 'string')
    ) {
      throw new UnauthorizedException('Invalid campus session.');
    }

    const roles = this.reflector.getAllAndOverride(Roles, [context.getHandler(), context.getClass()]);
    const userRoles = claims.roles;
    if (!roles?.some(role => userRoles.includes(role))) {
      throw new ForbiddenException('Your role cannot perform this action.');
    }

    request.campusUserId = claims.sub;
    return true;
  }
}

export const CampusUserId = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  return context.switchToHttp().getRequest<CampusRequest>().campusUserId;
});
