import {
  createParamDecorator,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";

type StudentRequest = Request & { studentId: string };

@Injectable()
export class StudentTokenGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<StudentRequest>();
    const token = /^Bearer ([^\s]+)$/i.exec(
      request.headers.authorization ?? "",
    )?.[1];
    if (!token) throw new UnauthorizedException("Sign in to continue.");

    let claims: { sub?: unknown; exp?: unknown; roles?: unknown };
    try {
      claims = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException(
        "Your session has expired. Sign in again.",
      );
    }

    if (
      typeof claims.sub !== "string" ||
      !claims.sub.trim() ||
      typeof claims.exp !== "number" ||
      !Array.isArray(claims.roles) ||
      !claims.roles.every((role: unknown) => typeof role === "string")
    ) {
      throw new UnauthorizedException("Invalid session.");
    }
    if (!claims.roles.includes("student"))
      throw new ForbiddenException("Student access is required.");

    request.studentId = claims.sub;
    return true;
  }
}

export const StudentId = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    return context.switchToHttp().getRequest<StudentRequest>().studentId;
  },
);
