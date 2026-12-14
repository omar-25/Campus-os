import { UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { JwtGuard } from './jwt.guard.js';

describe('JwtGuard', () => {
  const jwt = new JwtService({
    secret: 'student-chat-test',
    verifyOptions: { algorithms: ['HS256'] },
  });
  const guard = new JwtGuard(jwt);
  const student = { sub: 'ST001', roles: ['student'] };

  it('should be defined', () => {
    expect(guard).toBeDefined();
  });

  it('attaches the subject and role from a valid bearer token', async () => {
    const { context, request } = makeContext(`Bearer ${jwt.sign(student)}`);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toMatchObject(student);
  });

  it.each([
    ['missing', undefined],
    ['invalid', 'Bearer invalid'],
    ['expired', `Bearer ${jwt.sign(student, { expiresIn: -1 })}`],
  ])('rejects a %s bearer token', async (_label, authorization) => {
    const { context, request } = makeContext(authorization);

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(request.user).toBeUndefined();
  });

  function makeContext(authorization?: string) {
    const request = { headers: { authorization }, user: undefined as unknown };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as ExecutionContext;
    return { context, request };
  }
});
