import type { Role, Session, User } from '@campus-os/web-session';

export { ROLES } from '@campus-os/web-session';
export type { Role, User };

export interface SignupStarted {
  signupId: string;
  email: string;
  expiresAt: string;
  resendAt: string;
}

export interface ResetStarted {
  resetId: string;
  email: string;
  expiresAt: string;
  resendAt: string;
}

export type LoginResult = Session;

/** `status` is 0 when no response arrived. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api';

async function request<T>(
  method: string,
  path: string,
  options: { body?: unknown; token?: string } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      "We can't reach Campus OS. Check your connection and try again.",
    );
  }

  const data = await response.json().catch(() => null);
  if (response.ok) return data as T;

  if (response.status >= 500) {
    throw new ApiError(
      response.status,
      'Campus OS is having a problem. Try again in a few minutes.',
    );
  }
  // NestJS sends a string, or a list of strings when validation fails.
  const message = [data?.message ?? 'Something went wrong. Try again.'].flat();
  const retryAfter = Number(data?.retryAfter);
  throw new ApiError(
    response.status,
    message.join('. '),
    retryAfter > 0 ? retryAfter : undefined,
  );
}

const rolesPath = (userId: string) =>
  `/auth/users/${encodeURIComponent(userId)}/roles`;

export const api = {
  signUp: (body: { name: string; email: string; password: string }) =>
    request<SignupStarted>('POST', '/auth/signup', { body }),

  verifySignup: (body: { signupId: string; code: string }) =>
    request<LoginResult>('POST', '/auth/signup/verify', { body }),

  resendSignupCode: (signupId: string) =>
    request<SignupStarted>('POST', '/auth/signup/resend', {
      body: { signupId },
    }),

  forgotPassword: (email: string) =>
    request<ResetStarted>('POST', '/auth/password/forgot', { body: { email } }),

  resendResetCode: (resetId: string) =>
    request<ResetStarted>('POST', '/auth/password/resend', {
      body: { resetId },
    }),

  verifyResetCode: (body: { resetId: string; code: string }) =>
    request<{ resetToken: string }>('POST', '/auth/password/verify', { body }),

  resetPassword: (body: { resetToken: string; password: string }) =>
    request<LoginResult>('POST', '/auth/password/reset', { body }),

  signIn: (body: { email: string; password: string }) =>
    request<LoginResult>('POST', '/auth/login', { body }),

  findUser: (email: string, token: string) =>
    request<User>('GET', `/auth/users?email=${encodeURIComponent(email)}`, {
      token,
    }),

  addRole: (userId: string, role: Role, token: string) =>
    request<User>('POST', rolesPath(userId), { body: { role }, token }),

  removeRole: (userId: string, role: Role, token: string) =>
    request<User>('DELETE', `${rolesPath(userId)}/${role}`, { token }),
};
