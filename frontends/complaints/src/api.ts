import type { AdminComplaint, Category, Complaint, Status } from './types';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

interface ComplaintInput {
  category: Category;
  subject: string;
  description: string;
  anonymous: boolean;
  courseCode?: string;
}

export interface ComplaintSnapshot {
  complaints: Complaint[];
  revision: string;
}

const baseUrl =
  (import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api') + '/complaints';

async function request<T>(
  method: string,
  path: string,
  token: string,
  { body, signal }: { body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const headers: Record<string, string> = { Authorization: 'Bearer ' + token };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let response: Response;
  try {
    response = await fetch(baseUrl + path, {
      method,
      headers,
      signal,
      cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(
      0,
      "We can't reach Campus OS. Check your connection and try again.",
    );
  }

  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (response.ok) return data as T;

  const messages: Record<number, string> = {
    400: 'Check the complaint details and try again.',
    401: 'Sign in to continue.',
    403: 'Your account cannot access this view.',
    404: 'This complaint could not be found.',
    409: 'The complaint status changed. Refresh the page and try again.',
  };
  throw new ApiError(
    response.status,
    messages[response.status] ?? 'Complaints are unavailable. Try again.',
  );
}

const adminPath = (id: string) => '/admin/' + encodeURIComponent(id);

export const api = {
  updates: (token: string, signal: AbortSignal, revision?: string) =>
    request<ComplaintSnapshot | undefined>(
      'GET',
      '/updates' +
        (revision ? '?revision=' + encodeURIComponent(revision) : ''),
      token,
      { signal },
    ),
  submit: (token: string, body: ComplaintInput) =>
    request<Complaint>('POST', '', token, { body }),
  adminList: (token: string, signal: AbortSignal) =>
    request<AdminComplaint[]>('GET', '/admin', token, { signal }),
  reply: (token: string, id: string, message: string) =>
    request<AdminComplaint>('POST', adminPath(id) + '/replies', token, {
      body: { message },
    }),
  status: (token: string, id: string, status: Status) =>
    request<AdminComplaint>('PATCH', adminPath(id) + '/status', token, {
      body: { status },
    }),
};
