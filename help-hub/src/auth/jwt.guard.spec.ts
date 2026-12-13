import { randomBytes } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { JwtGuard } from './jwt.guard.js';
import type { AuthenticatedUser } from './jwt.guard.js';

describe('JwtGuard', () => {
  const jwt = new JwtService({
    secret: randomBytes(32).toString('hex'),
    verifyOptions: { algorithms: ['HS256'] },
  });
  const otherIssuer = new JwtService({
    secret: randomBytes(32).toString('hex'),
  });
  const guard = new JwtGuard(jwt);
  const student = { sub: 'ST001', role: 'student' };

  it('attaches the verified identity from an unexpired HS256 token', async () => {
    const signed = jwt.sign(
      { ...student, displayName: 'Example' },
      { expiresIn: 60 },
    );
    const { context, request } = httpContext(`Bearer ${signed}`);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual(student);
  });

  const rejectedHeaders: [string, string | undefined][] = [
    ['missing bearer token', undefined],
    ['non-bearer authorization', 'Basic example'],
    ['malformed token', 'Bearer invalid'],
    [
      'invalid signature',
      `Bearer ${otherIssuer.sign(student, { expiresIn: 60 })}`,
    ],
    ['expired token', `Bearer ${jwt.sign(student, { expiresIn: -1 })}`],
    [
      'non-HS256 token',
      `Bearer ${jwt.sign(student, { algorithm: 'HS384', expiresIn: 60 })}`,
    ],
    [
      'missing subject',
      `Bearer ${jwt.sign({ role: 'student' }, { expiresIn: 60 })}`,
    ],
    [
      'blank role',
      `Bearer ${jwt.sign({ sub: 'ST001', role: ' ' }, { expiresIn: 60 })}`,
    ],
    ['missing expiration', `Bearer ${jwt.sign(student)}`],
  ];

  it.each(rejectedHeaders)(
    'rejects %s without attaching an identity',
    async (_case, authorization) => {
      const { context, request } = httpContext(authorization);

      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(request.user).toBeUndefined();
    },
  );

  function httpContext(authorization?: string) {
    const request: {
      headers: { authorization?: string };
      user?: AuthenticatedUser;
    } = {
      headers: { authorization },
    };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as ExecutionContext;
    return { context, request };
  }
});
