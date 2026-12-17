import type { NextRequest } from 'next/server';
import { deadlineAuthorization, fetchDeadlineService, sessionCookie } from '@/features/deadlines/service';

const noStore = { 'Cache-Control': 'private, no-store' };

function errorResponse(message: string, status: number) {
  return Response.json({ message }, { status, headers: noStore });
}

function routePath(method: string, segments: string[]) {
  const [id, operation] = segments;
  if (!id && (method === 'POST' || method === 'GET')) return '/deadlines';
  if (!id || !/^[a-f0-9]{24}$/i.test(id)) return null;

  if (segments.length === 1 && (method === 'PUT' || method === 'DELETE')) {
    return '/deadlines/' + id;
  }
  if (segments.length === 2 && operation === 'completion' && method === 'PATCH') {
    return '/deadlines/' + id + '/completion';
  }
  return null;
}

async function proxy(request: NextRequest, context: { params: Promise<{ segments?: string[] }> }) {
  const { segments = [] } = await context.params;
  const path = routePath(request.method, segments);
  if (!path) return errorResponse('Deadline route not found.', 404);

  const headerToken = request.headers.get('authorization');
  if (request.method !== 'GET' && !headerToken) {
    const host = request.headers.get('host');
    const requestOrigin = host ? request.nextUrl.protocol + '//' + host : request.nextUrl.origin;
    const origin = process.env.DEADLINE_WEB_ORIGIN ?? requestOrigin;
    if (request.headers.get('origin') !== origin) {
      return errorResponse('Save deadlines from the Campus OS page.', 403);
    }
  }

  const authorization = await deadlineAuthorization(headerToken, request.cookies.get(sessionCookie)?.value);
  const hasBody = request.method !== 'GET' && request.method !== 'DELETE';

  try {
    const response = await fetchDeadlineService(path, authorization, {
      method: request.method,
      headers: hasBody ? { 'Content-Type': 'application/json' } : undefined,
      body: hasBody ? await request.text() : undefined,
    });

    if (response.status >= 500) return errorResponse('The deadline service is unavailable.', 503);

    const responseHeaders = new Headers(noStore);
    const type = response.headers.get('content-type');
    if (type) responseHeaders.set('Content-Type', type);
    return new Response(response.body, { status: response.status, headers: responseHeaders });
  } catch {
    return errorResponse('The deadline service is unavailable.', 503);
  }
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
