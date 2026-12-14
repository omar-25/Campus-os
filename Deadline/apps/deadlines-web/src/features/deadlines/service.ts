import 'server-only';
import { SignJWT } from 'jose';

export const sessionCookie = 'campus_os_access_token';

export async function deadlineAuthorization(header: string | null, cookie?: string) {
  if (header) return header;
  if (cookie) return 'Bearer ' + cookie;
  if (process.env.NODE_ENV !== 'development' || process.env.DEADLINE_DEMO_MODE !== 'true') {
    return null;
  }

  const secret = process.env.DEADLINE_JWT_SECRET ?? 'campus-os-deadlines-local-demo-only-key';
  const token = await new SignJWT({ role: 'student' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('campus-os')
    .setAudience('campus-os-deadlines')
    .setSubject('local-demo-student')
    .setIssuedAt()
    .setExpirationTime('2m')
    .sign(new TextEncoder().encode(secret));

  return 'Bearer ' + token;
}

export function fetchDeadlineService(path: string, authorization: string | null, init: RequestInit = {}) {
  const origin = process.env.DEADLINE_SERVICE_URL ?? 'http://127.0.0.1:4010';
  const requestHeaders = new Headers(init.headers);
  if (authorization) requestHeaders.set('Authorization', authorization);

  return fetch(new URL(path, origin), {
    ...init,
    headers: requestHeaders,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
}
