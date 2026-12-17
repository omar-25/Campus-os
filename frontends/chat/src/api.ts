export interface CourseList {
  studentId: string;
  courses: string[];
}

export interface Room {
  _id: string;
  name: string;
  courseId: string;
  type: 'course' | 'subgroup';
  parentRoomId: string | null;
  description?: string;
}

export interface SubgroupFields {
  parentRoomId: string;
  name: string;
  description: string;
}

export interface SubgroupRequest {
  _id: string;
  parentRoomId: string;
  courseId: string;
  studentId: string;
  name: string;
  description: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  subgroupId?: string;
}

export interface RoomMember {
  studentId: string;
  joinedAt: string;
  muted: boolean;
  displayName?: string;
  online: boolean;
}

export interface AuthAccount {
  id: string;
  name: string;
  email: string;
}

export interface Message {
  _id: string;
  roomId: string;
  senderId: string;
  senderName?: string;
  content: string;
  createdAt: string;
}

export interface MessageDeletion {
  roomId: string;
  messageId: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const BASE_URL = (
  import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api'
).replace(/\/$/, '');
const id = encodeURIComponent;

async function request<T>(
  method: string,
  path: string,
  token: string,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}/chat${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      0,
      'Campus OS could not be reached. Check your connection and try again.',
    );
  }

  const data = await response.json().catch(() => null);
  if (response.ok && data !== null) return data as T;
  if (response.status >= 500 || response.ok) {
    throw new ApiError(
      response.status,
      'Chat is unavailable right now. Try again in a few minutes.',
    );
  }
  const message = [data?.message ?? 'Something went wrong. Try again.']
    .flat()
    .join('. ');
  throw new ApiError(response.status, message);
}

export const api = {
  courses: (token: string) =>
    request<CourseList>('GET', '/courses/my-courses', token),
  rooms: (token: string) => request<Room[]>('GET', '/rooms/my-rooms', token),
  availableRooms: (token: string) =>
    request<Room[]>('GET', '/rooms/available', token),
  adminRooms: (token: string) => request<Room[]>('GET', '/admin/rooms', token),
  createRoom: (
    room: { courseId: string; name: string; description: string },
    token: string,
  ) => request<Room>('POST', '/admin/rooms', token, room),
  editRoom: (
    roomId: string,
    fields: { name: string; description: string },
    token: string,
    subgroup = false,
  ) =>
    request<Room>(
      'PATCH',
      `/admin/rooms/${subgroup ? 'subgroups/' : ''}${id(roomId)}`,
      token,
      fields,
    ),
  deleteRoom: (roomId: string, token: string, subgroup = false) =>
    request<{ roomIds: string[] }>(
      'DELETE',
      `/admin/rooms/${subgroup ? 'subgroups/' : ''}${id(roomId)}`,
      token,
    ),
  members: (roomId: string, token: string) =>
    request<RoomMember[]>('GET', `/admin/rooms/${id(roomId)}/members`, token),
  findAccount: (email: string, token: string) =>
    request<AuthAccount>(
      'GET',
      `/admin/rooms/accounts/search?${new URLSearchParams({ email })}`,
      token,
    ),
  addMember: (roomId: string, accountId: string, token: string) =>
    request('POST', `/admin/rooms/${id(roomId)}/members`, token, { accountId }),
  setMuted: (
    roomId: string,
    studentId: string,
    muted: boolean,
    token: string,
  ) =>
    request(
      'PATCH',
      `/admin/rooms/${id(roomId)}/members/${id(studentId)}`,
      token,
      { muted },
    ),
  kick: (roomId: string, studentId: string, token: string) =>
    request(
      'DELETE',
      `/admin/rooms/${id(roomId)}/members/${id(studentId)}`,
      token,
    ),
  adminMessages: (roomId: string, token: string) =>
    request<Message[]>('GET', `/admin/rooms/${id(roomId)}/messages`, token),
  joinCourse: (courseId: string, token: string) =>
    request<Room>('POST', `/rooms/join/${id(courseId)}`, token),
  subgroups: (parentId: string, token: string) =>
    request<Room[]>('GET', `/rooms/${id(parentId)}/subgroups`, token),
  requestSubgroup: (fields: SubgroupFields, token: string) =>
    request<SubgroupRequest>('POST', '/rooms/subgroups', token, fields),
  mySubgroupRequests: (token: string) =>
    request<SubgroupRequest[]>('GET', '/rooms/subgroup-requests', token),
  pendingSubgroupRequests: (token: string) =>
    request<SubgroupRequest[]>('GET', '/admin/rooms/subgroup-requests', token),
  approveSubgroupRequest: (requestId: string, token: string) =>
    request<SubgroupRequest>(
      'POST',
      `/admin/rooms/subgroup-requests/${id(requestId)}/approve`,
      token,
    ),
  rejectSubgroupRequest: (requestId: string, reason: string, token: string) =>
    request<SubgroupRequest>(
      'POST',
      `/admin/rooms/subgroup-requests/${id(requestId)}/reject`,
      token,
      { reason },
    ),
  createAdminSubgroup: (fields: SubgroupFields, token: string) =>
    request<Room>('POST', '/admin/rooms/subgroups', token, fields),
  joinSubgroup: (subgroupId: string, token: string) =>
    request<Room>('POST', `/rooms/subgroups/${id(subgroupId)}/join`, token),
  messages: (roomId: string, token: string) =>
    request<Message[]>('GET', `/messages/${id(roomId)}`, token),
  deleteMessage: (messageId: string, token: string) =>
    request<MessageDeletion & { success: true }>(
      'DELETE',
      `/messages/${id(messageId)}`,
      token,
    ),
};

export function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Something went wrong. Try again.';
}
