import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

@Injectable()
export class JwtGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    const authorization = request.headers.authorization;

    if (!authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token is required');
    }

    const token = authorization.slice(7).trim();

    try {
      const payload = await this.jwtService.verifyAsync(token);

      if (
        !payload.sub ||
        !Array.isArray(payload.roles) ||
        !payload.roles.length
      ) {
        throw new UnauthorizedException('Invalid token payload');
      }

      request.user = payload;

      return true;
    } catch (error) {
      console.error(
        'JWT verification failed:',
        error instanceof Error ? error.message : 'Unknown error',
      );

      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}