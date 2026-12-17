export interface DeadlineInput {
  title: string;
  course: string;
  kind: 'assignment' | 'exam';
  dueAt: string;
}

export interface Deadline extends DeadlineInput {
  id: string;
  completedAt: string | null;
  reminderRaisedAt: string | null;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api';

async function request<T>(
  method: string,
  path: string,
  { token, body }: { token: string; body?: unknown },
): Promise<T> {
  const headers: Record<string, string> = { Authorization: 'Bearer ' + token };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(BASE_URL + '/deadlines' + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(
      0,
      "We can't reach Campus OS. Check your connection and try again.",
    );
  }

  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (response.ok) return data as T;

  if (response.status === 503) {
    throw new ApiError(
      503,
      'Deadlines are unavailable. Try again in a few minutes.',
    );
  }
  if (response.status >= 500) {
    throw new ApiError(
      response.status,
      'Campus OS is having a problem. Try again in a few minutes.',
    );
  }

  const message =
    typeof data?.message === 'string'
      ? data.message
      : 'Check the deadline details and try again.';
  throw new ApiError(response.status, message);
}

const deadlinePath = (id: string) => '/' + encodeURIComponent(id);

export const api = {
  list: (token: string) => request<Deadline[]>('GET', '', { token }),
  create: (body: DeadlineInput, token: string) =>
    request<Deadline>('POST', '', { token, body }),
  update: (id: string, body: DeadlineInput, token: string) =>
    request<Deadline>('PUT', deadlinePath(id), { token, body }),
  setCompletion: (id: string, completed: boolean, token: string) =>
    request<Deadline>('PATCH', deadlinePath(id) + '/completion', {
      token,
      body: { completed },
    }),
  remove: (id: string, token: string) =>
    request<void>('DELETE', deadlinePath(id), { token }),
};
