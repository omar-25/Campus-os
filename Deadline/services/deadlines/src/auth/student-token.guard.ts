import {
  CanActivate, createParamDecorator, ExecutionContext, ForbiddenException,
  Injectable, UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

type StudentRequest = Request & { studentId: string };

@Injectable()
export class StudentTokenGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<StudentRequest>();
    const token = /^Bearer ([^\s]+)$/i.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException('Sign in to continue.');

    let claims: { sub?: unknown; exp?: unknown; role?: unknown };
    try {
      claims = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Your session has expired. Sign in again.');
    }

    if (typeof claims.sub !== 'string' || !claims.sub.trim() || typeof claims.exp !== 'number') {
      throw new UnauthorizedException('Invalid session.');
    }
    if (claims.role !== 'student') throw new ForbiddenException('Student access is required.');

    request.studentId = claims.sub;
    return true;
  }
}

export const StudentId = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  return context.switchToHttp().getRequest<StudentRequest>().studentId;
});
