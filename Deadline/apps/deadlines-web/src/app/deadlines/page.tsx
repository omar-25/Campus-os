import { cookies, headers } from 'next/headers';
import { DeadlineBoard } from '@/features/deadlines/deadline-board';
import { deadlineAuthorization, fetchDeadlineService, sessionCookie } from '@/features/deadlines/service';
import type { Deadline, DeadlineStatus } from '@/features/deadlines/types';

export default async function DeadlinesPage() {
  const [requestHeaders, requestCookies] = await Promise.all([headers(), cookies()]);
  const authorization = await deadlineAuthorization(
    requestHeaders.get('authorization'),
    requestCookies.get(sessionCookie)?.value,
  );

  let status: DeadlineStatus = 'ready';
  let deadlines: Deadline[] = [];

  try {
    const response = await fetchDeadlineService('/deadlines', authorization);
    if (response.ok) {
      deadlines = await response.json() as Deadline[];
    } else if (response.status === 401) {
      status = 'signed-out';
    } else if (response.status === 403) {
      status = 'forbidden';
    } else {
      status = 'unavailable';
    }
  } catch {
    status = 'unavailable';
  }

  return <DeadlineBoard deadlines={deadlines} status={status} now={Date.now()} />;
}
