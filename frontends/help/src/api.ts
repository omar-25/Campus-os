export const categories = {
  QUESTIONS: 'Question',
  LOST_AND_FOUND: 'Lost item',
} as const;
export type Category = keyof typeof categories;

export const TITLE_LIMIT = 150;
export const BODY_LIMIT = 2000;
export const SEARCH_LIMIT = 150;

export interface PostFields {
  title: string;
  body: string;
  category: Category;
}

export interface Post extends PostFields {
  _id: string;
  authorId: string;
  createdAt: string;
}

export interface Reply {
  _id: string;
  postId: string;
  authorId: string;
  body: string;
  createdAt: string;
}

const base = (
  import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api'
).replace(/\/$/, '');
const postPath = (id: string) => `/posts/${encodeURIComponent(id)}`;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  token: string,
  method = 'GET',
  body?: object,
): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (body) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(`${base}/help${path}`, {
      method,
      headers,
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      0,
      'Could not reach Help Hub. Check your connection and try again.',
    );
  }

  const data = await response.json().catch(() => undefined);
  if (response.ok && data !== undefined) return data as T;
  const messages = [data?.message]
    .flat()
    .filter((value): value is string => typeof value === 'string');
  throw new ApiError(
    response.status,
    !response.ok && response.status < 500 && messages.length
      ? messages.join(' ')
      : 'Help Hub is unavailable right now. Try again in a moment.',
  );
}

export const api = {
  posts: (token: string, query: string) =>
    request<Post[]>(
      query ? `/posts/search?${new URLSearchParams({ q: query })}` : '/posts',
      token,
    ),
  createPost: (token: string, fields: PostFields) =>
    request<Post>('/posts', token, 'POST', fields),
  post: (token: string, id: string) => request<Post>(postPath(id), token),
  replies: (token: string, id: string) =>
    request<Reply[]>(`${postPath(id)}/replies`, token),
  reply: (token: string, id: string, body: string) =>
    request<Reply>(`${postPath(id)}/replies`, token, 'POST', { body }),
  deletePost: (token: string, id: string) =>
    request<{ success: true; postId: string }>(postPath(id), token, 'DELETE'),
  deleteReply: (token: string, id: string) =>
    request<{ success: true; replyId: string }>(
      `/replies/${encodeURIComponent(id)}`,
      token,
      'DELETE',
    ),
};

export function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Something went wrong. Try again.';
}
