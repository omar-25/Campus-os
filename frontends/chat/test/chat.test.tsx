import { STORAGE_KEY } from '@campus-os/web-session';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { io } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { leave } from '../src/leave';
import {
  course,
  directory,
  gateway,
  login,
  message,
  open,
  response,
  subgroup,
  TestSocket,
} from './support';

vi.mock('socket.io-client', () => ({ io: vi.fn() }));

const history = `/api/chat/messages/${course._id}`;
const ownMessage = message({
  _id: 'own-message',
  senderId: 'current-student',
  content: 'I can share my notes',
  createdAt: '2026-12-17T10:01:00.000Z',
});
const sockets: TestSocket[] = [];

async function currentSocket() {
  await waitFor(() => expect(sockets.length).toBeGreaterThan(0));
  return sockets.at(-1)!;
}

beforeEach(() => {
  vi.mocked(io).mockImplementation(() => {
    const socket = new TestSocket();
    sockets.push(socket);
    return socket as unknown as ReturnType<typeof io>;
  });
});

afterEach(() => {
  sockets.length = 0;
  vi.mocked(io).mockReset();
});

describe('Campus OS session and navigation', () => {
  it('redirects a signed-out visitor and includes the chat return path', async () => {
    const redirect = vi.spyOn(leave, 'to').mockImplementation(() => {});
    open(`/chat/rooms/${course._id}?from=account`, null);
    await waitFor(() =>
      expect(redirect).toHaveBeenCalledWith(
        `/signin?next=${encodeURIComponent(`/chat/rooms/${course._id}?from=account`)}`,
      ),
    );
    expect(io).not.toHaveBeenCalled();
  });

  it('shares the authenticated identity and preserves role-aware navigation', async () => {
    const session = login(['student', 'admin']);
    const calls = gateway(...directory([], []));
    open('/chat/', session);
    expect(await screen.findByText('Sara Ali')).toBeVisible();
    const navigation = within(screen.getByRole('navigation', { name: 'Main' }));
    expect(
      navigation.getAllByRole('link').map((link) => link.textContent?.trim()),
    ).toEqual([
      'Your account',
      'Food',
      'Chat',
      'Course Rooms',
      'Manage Rooms',
      'Subgroup Requests',
      'Help Hub',
      'Accounts',
    ]);
    expect(navigation.getByRole('link', { name: 'Food' })).toHaveAttribute(
      'href',
      '/food/',
    );
    expect(navigation.getByRole('link', { name: 'Help Hub' })).toHaveAttribute('href', '/help/');
    expect(navigation.getByRole('link', { name: 'Course Rooms' }).querySelector('svg'))
      .toHaveClass('lucide-messages-square');
    expect(
      await screen.findByText('You have no courses available.'),
    ).toBeVisible();
    expect(
      calls.every(
        (call) => call.authorization === `Bearer ${session.accessToken}`,
      ),
    ).toBe(true);
  });

  it('does not load a room for an admin without the student role', async () => {
    const calls = gateway();
    open(`/chat/rooms/${course._id}`, login(['admin']));
    expect(
      await screen.findByText('Course rooms are available to students.'),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Accounts' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Chat' })).toHaveAttribute(
      'href',
      '/chat/manage',
    );
    expect(calls).toHaveLength(0);
    expect(io).not.toHaveBeenCalled();
  });

  it('offers the shared sign-in page when a stored session has expired', async () => {
    open('/chat/rooms', login(['student'], -10));
    expect(
      await screen.findByRole('heading', { name: 'Session expired' }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/signin?next=%2Fchat%2Frooms',
    );
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('ends the shared session on a Gateway 401', async () => {
    gateway(
      [
        'GET',
        '/api/chat/courses/my-courses',
        [401, { message: 'Unauthorized' }],
      ],
      ['GET', '/api/chat/rooms/my-rooms', [200, []]],
    );
    open('/chat/rooms');
    expect(
      await screen.findByRole('heading', { name: 'Session expired' }),
    ).toBeVisible();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});

describe('Course rooms and subgroups', () => {
  it('does not offer a Join action for a course without an existing room', async () => {
    gateway(...directory([], ['CS425'], []));
    open();
    expect(
      await screen.findByText('No course rooms have been opened yet.'),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Join CS425' }),
    ).not.toBeInTheDocument();
  });

  it('lists enrolled courses and joins through the Gateway before opening history', async () => {
    const calls = gateway(
      ...directory([]),
      ['POST', '/api/chat/rooms/join/CS425', [201, course]],
      ['GET', history, [200, [message(), ownMessage]]],
    );
    const { user } = open();
    expect(
      await screen.findByRole('heading', { name: 'Course rooms' }),
    ).toBeVisible();
    await user.click(await screen.findByRole('button', { name: 'Join CS425' }));
    expect(
      await screen.findByRole('heading', { name: course.name }),
    ).toBeVisible();
    expect(await screen.findByText(ownMessage.content)).toBeVisible();
    const feed = within(screen.getByRole('list', { name: 'Messages' }));
    expect(feed.getByText('another-student,')).toBeVisible();
    expect(feed.getByText('You,')).toBeVisible();
    expect(
      feed.getAllByRole('time').map((time) => time.getAttribute('datetime')),
    ).toEqual([message().createdAt, ownMessage.createdAt]);
    expect(calls.filter(({ method }) => method === 'POST')).toMatchObject([
      { path: '/api/chat/rooms/join/CS425', body: undefined },
    ]);
  });

  it('shows the empty enrollment state and blocks deep links to unjoined rooms', async () => {
    const calls = gateway(...directory([], []));
    open(`/chat/rooms/${course._id}`);
    expect(
      await screen.findByText('You have no courses available.'),
    ).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'Room unavailable' }),
    ).toBeVisible();
    expect(calls.some((call) => call.path.includes('/messages/'))).toBe(false);
    expect(io).not.toHaveBeenCalled();
  });

  it('surfaces a denied join and never opens that room', async () => {
    gateway(...directory([]), [
      'POST',
      '/api/chat/rooms/join/CS425',
      [403, { message: 'You are not enrolled in this course' }],
    ]);
    const { user } = open();
    await user.click(await screen.findByRole('button', { name: 'Join CS425' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You are not enrolled in this course',
    );
    expect(io).not.toHaveBeenCalled();
  });

  it('retries an unavailable directory and renders an empty message history', async () => {
    let unavailable = true;
    gateway(
      [
        'GET',
        '/api/chat/courses/my-courses',
        () =>
          unavailable
            ? response(503, { message: 'Unavailable' })
            : response(200, {
                studentId: 'current-student',
                courses: ['CS425'],
              }),
      ],
      ...directory().slice(1),
      ['GET', history, [200, []]],
    );
    const { user } = open();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Chat is unavailable',
    );
    unavailable = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No messages yet.')).toBeVisible();
  });

  it('discovers a subgroup, joins it and navigates back to the parent', async () => {
    const calls = gateway(
      ...directory(),
      ['GET', history, [200, []]],
      [
        'POST',
        `/api/chat/rooms/subgroups/${subgroup._id}/join`,
        [201, subgroup],
      ],
      ['GET', `/api/chat/messages/${subgroup._id}`, [200, []]],
    );
    const { user } = open();
    await user.click(
      await screen.findByRole('button', { name: `Join ${subgroup.name}` }),
    );
    expect(
      await screen.findByRole('heading', { name: subgroup.name }),
    ).toBeVisible();
    await user.click(screen.getByRole('link', { name: course.name }));
    expect(
      await screen.findByRole('heading', { name: course.name }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: subgroup.name })).toBeVisible();
    expect(
      calls.some(
        (call) => call.method === 'POST' && call.path.endsWith('/join'),
      ),
    ).toBe(true);
  });

  it('submits a pending subgroup request and refreshes access on a real-time approval', async () => {
    const created = { ...subgroup, name: 'Study circle' };
    let submitted = {
      _id: 'request-id',
      parentRoomId: course._id,
      name: created.name,
      courseId: course.courseId,
      status: 'pending',
    };
    let joined = [course];
    const calls = gateway(
      ['GET', '/api/chat/rooms/my-rooms', () => response(200, joined)],
      ...directory(),
      ['GET', history, [200, []]],
      ['POST', '/api/chat/rooms/subgroups', [201, submitted]],
      [
        'GET',
        '/api/chat/rooms/subgroup-requests',
        () => response(200, [submitted]),
      ],
      ['GET', `/api/chat/messages/${created._id}`, [200, []]],
    );
    const { user } = open();
    await user.click(
      await screen.findByRole('button', { name: 'Create subgroup' }),
    );
    await user.type(
      screen.getByRole('textbox', { name: 'Subgroup name' }),
      '  Study circle  ',
    );
    await user.type(
      screen.getByRole('textbox', { name: 'Description (optional)' }),
      '  Exam review  ',
    );
    await user.click(screen.getByRole('button', { name: 'Submit request' }));
    expect(await screen.findByText(/CS425 · Pending/)).toBeVisible();
    expect(
      screen.queryByRole('link', { name: 'Open subgroup' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: created.name }),
    ).not.toBeInTheDocument();
    expect(calls.find(({ method }) => method === 'POST')?.body).toEqual({
      parentRoomId: course._id,
      name: 'Study circle',
      description: 'Exam review',
    });
    const socket = await currentSocket();
    await socket.authenticate();
    submitted = {
      ...submitted,
      status: 'approved',
      subgroupId: created._id,
    } as typeof submitted;
    joined = [course, created];
    const before = calls.filter(({ path }) =>
      path.endsWith(`/${course._id}/subgroups`),
    ).length;
    await socket.receive('subgroupRequestUpdated', {
      requestId: submitted._id,
      status: 'approved',
    });
    await user.click(
      await screen.findByRole('link', { name: 'Open subgroup' }),
    );
    expect(
      await screen.findByRole('heading', { name: created.name }),
    ).toBeVisible();
    expect(
      calls.filter(({ path }) => path.endsWith(`/${course._id}/subgroups`))
        .length,
    ).toBeGreaterThan(before);
  });

  it('shows creation under every joined course and submits for an inactive course without switching conversations', async () => {
    const second = {
      ...course,
      _id: 'second-course',
      courseId: 'CS455',
      name: 'Networks',
    };
    const unjoined = {
      ...course,
      _id: 'unjoined-course',
      courseId: 'CS489',
      name: 'Capstone',
    };
    const submitted = {
      _id: 'request-id',
      parentRoomId: second._id,
      courseId: second.courseId,
      name: 'Revision group',
      status: 'pending',
    };
    const calls = gateway(
      ...directory(
        [course, second],
        [course.courseId, second.courseId, unjoined.courseId],
        [course, second, unjoined],
      ),
      ['GET', history, [200, []]],
      ['POST', '/api/chat/rooms/subgroups', [201, submitted]],
      ['GET', '/api/chat/rooms/subgroup-requests', [200, [submitted]]],
    );
    const { user } = open();
    const firstRoom = (
      await screen.findByRole('link', { name: course.name })
    ).closest('li')!;
    const secondRoom = screen
      .getByRole('link', { name: second.name })
      .closest('li')!;
    const unjoinedRoom = screen
      .getByRole('button', { name: 'Join CS489' })
      .closest('li')!;
    expect(
      within(firstRoom).getByRole('button', { name: 'Create subgroup' }),
    ).toBeVisible();
    expect(
      within(unjoinedRoom).queryByRole('button', { name: 'Create subgroup' }),
    ).not.toBeInTheDocument();
    await user.click(
      within(secondRoom).getByRole('button', { name: 'Create subgroup' }),
    );
    const form = within(
      screen.getByRole('form', { name: 'Create subgroup in Networks' }),
    );
    await user.type(
      form.getByRole('textbox', { name: 'Subgroup name' }),
      submitted.name,
    );
    await user.click(form.getByRole('button', { name: 'Submit request' }));
    expect(await screen.findByText('CS455 · Pending')).toBeVisible();
    expect(screen.getByRole('heading', { name: course.name })).toBeVisible();
    expect(calls.find(({ method }) => method === 'POST')?.body).toEqual({
      parentRoomId: second._id,
      name: submitted.name,
      description: '',
    });
  });

  it('lets a student request and open a subgroup from an administrator-granted course', async () => {
    let joined = [course];
    const submitted = {
      _id: 'granted-room-request',
      parentRoomId: course._id,
      courseId: course.courseId,
      name: subgroup.name,
      status: 'pending',
    };
    let currentRequest: typeof submitted & { subgroupId?: string } = submitted;
    const calls = gateway(
      ['GET', '/api/chat/rooms/my-rooms', () => response(200, joined)],
      ...directory([course], [], []),
      ['GET', history, [200, []]],
      ['POST', '/api/chat/rooms/subgroups', [201, submitted]],
      [
        'GET',
        '/api/chat/rooms/subgroup-requests',
        () => response(200, [currentRequest]),
      ],
      ['GET', `/api/chat/messages/${subgroup._id}`, [200, []]],
    );
    const { user } = open();
    expect(
      await screen.findByRole('heading', { name: course.name }),
    ).toBeVisible();
    const create = screen.getByRole('button', { name: 'Create subgroup' });
    expect(create).toBeEnabled();
    await user.click(create);
    await user.type(
      screen.getByRole('textbox', { name: 'Subgroup name' }),
      submitted.name,
    );
    await user.click(screen.getByRole('button', { name: 'Submit request' }));
    expect(await screen.findByText('CS425 · Pending')).toBeVisible();
    expect(calls.find(({ method }) => method === 'POST')?.body).toEqual({
      parentRoomId: course._id,
      name: submitted.name,
      description: '',
    });

    const socket = await currentSocket();
    await socket.authenticate();
    joined = [course, subgroup];
    currentRequest = {
      ...submitted,
      status: 'approved',
      subgroupId: subgroup._id,
    };
    await socket.receive('subgroupRequestUpdated', {
      requestId: submitted._id,
      status: 'approved',
    });
    await user.click(
      await screen.findByRole('link', { name: 'Open subgroup' }),
    );
    expect(
      await screen.findByRole('heading', { name: subgroup.name }),
    ).toBeVisible();
    expect(
      calls.some(({ path }) => path.endsWith(`/${course._id}/subgroups`)),
    ).toBe(false);
  });

  it('refreshes a rejected request and shows its reason without adding a room', async () => {
    let pending = true;
    gateway(
      ...directory(),
      ['GET', history, [200, []]],
      [
        'GET',
        '/api/chat/rooms/subgroup-requests',
        () =>
          response(200, [
            {
              _id: 'request-id',
              parentRoomId: course._id,
              name: 'Lab prep',
              courseId: course.courseId,
              status: pending ? 'pending' : 'rejected',
              rejectionReason: pending
                ? undefined
                : 'The lab already has a subgroup.',
            },
          ]),
      ],
    );
    const { user } = open();
    await user.click(
      await screen.findByRole('button', { name: 'View my requests' }),
    );
    expect(await screen.findByText(/CS425 · Pending/)).toBeVisible();
    const socket = await currentSocket();
    await socket.authenticate();
    pending = false;
    await socket.receive('subgroupRequestUpdated', {
      requestId: 'request-id',
      status: 'rejected',
    });
    expect(
      await screen.findByText('The lab already has a subgroup.'),
    ).toBeVisible();
    expect(screen.getByText(/CS425 · Rejected/)).toBeVisible();
    expect(
      screen.queryByRole('link', { name: 'Open subgroup' }),
    ).not.toBeInTheDocument();
  });
});

describe('Live messages and moderation', () => {
  it('shows multiple trusted typing names and ignores self and other-room indicators', async () => {
    gateway(...directory(), ['GET', history, [200, []]]);
    open();
    const socket = await currentSocket();
    await socket.authenticate();
    await socket.receive('roomTypingChanged', {
      roomId: course._id,
      studentId: 'current-student',
      displayName: 'Sara',
      typing: true,
    });
    await socket.receive('roomTypingChanged', {
      roomId: subgroup._id,
      studentId: 'unrelated',
      displayName: 'Unrelated',
      typing: true,
    });
    const kareem = {
      roomId: course._id,
      studentId: 'kareem',
      displayName: 'Kareem',
    };
    await socket.receive('roomTypingChanged', { ...kareem, typing: true });
    expect(screen.getByText('Kareem is typing…')).toBeVisible();
    await socket.receive('roomTypingChanged', {
      roomId: course._id,
      studentId: 'omar',
      displayName: 'Omar',
      typing: true,
    });
    expect(screen.getByText('Kareem and Omar are typing…')).toBeVisible();
    await socket.receive('roomTypingChanged', { ...kareem, typing: false });
    expect(screen.getByText('Omar is typing…')).toBeVisible();
    await socket.drop();
    expect(screen.queryByText(/is typing/)).not.toBeInTheDocument();
  });

  it('throttles typing updates and stops after three idle seconds or on mute', async () => {
    gateway(...directory(), ['GET', history, [200, []]]);
    open();
    const socket = await currentSocket();
    await socket.authenticate();
    const composer = screen.getByRole('textbox', { name: 'Write a message' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      fireEvent.change(composer, { target: { value: 'A' } });
      fireEvent.change(composer, { target: { value: 'AB' } });
      expect(
        socket.emit.mock.calls.filter(([event]) => event === 'typingStart'),
      ).toHaveLength(1);
      act(() => vi.advanceTimersByTime(1250));
      expect(
        socket.emit.mock.calls.filter(([event]) => event === 'typingStart'),
      ).toHaveLength(2);
      act(() => vi.advanceTimersByTime(1749));
      expect(socket.emit).not.toHaveBeenCalledWith('typingStop', {
        roomId: course._id,
      });
      act(() => vi.advanceTimersByTime(1));
      expect(socket.emit).toHaveBeenLastCalledWith('typingStop', {
        roomId: course._id,
      });
      fireEvent.change(composer, { target: { value: 'New draft' } });
      expect(socket.emit).toHaveBeenLastCalledWith('typingStart', {
        roomId: course._id,
      });
      await socket.receive('roomMuteChanged', {
        roomId: course._id,
        muted: true,
      });
      expect(socket.emit).toHaveBeenLastCalledWith('typingStop', {
        roomId: course._id,
      });
    } finally {
      vi.useRealTimers();
    }
  });
  it('keeps history visible when muted and removes it and enables rejoining after a kick', async () => {
    gateway(...directory(), ['GET', history, [200, [message()]]]);
    const { user } = open();
    expect(await screen.findByText(message().content)).toBeVisible();
    const socket = await currentSocket();
    await socket.authenticate();
    await user.type(
      screen.getByRole('textbox', { name: 'Write a message' }),
      'Draft',
    );
    await socket.receive('roomMuteChanged', {
      roomId: course._id,
      muted: true,
    });
    expect(
      screen.getByText(
        'You are muted in this room. You can still read messages.',
      ),
    ).toBeVisible();
    expect(screen.getByText(message().content)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    await socket.receive('roomMuteChanged', {
      roomId: course._id,
      muted: false,
    });
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
    await socket.receive('roomAccessRevoked', {
      roomId: course._id,
      reason: 'kicked',
    });
    expect(screen.queryByText(message().content)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join CS425' })).toBeVisible();
  });

  it('removes the room and its Join action on deletion', async () => {
    gateway(...directory(), ['GET', history, [200, []]]);
    open();
    expect(
      await screen.findByRole('heading', { name: course.name }),
    ).toBeVisible();
    const socket = await currentSocket();
    await socket.receive('roomAccessRevoked', {
      roomId: course._id,
      reason: 'deleted',
    });
    expect(
      screen.getByText('No course rooms have been opened yet.'),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Join CS425' }),
    ).not.toBeInTheDocument();
  });

  it('uses the session handshake, sends once and reconciles duplicate socket and history messages', async () => {
    let latestHistory = [message()];
    const session = login();
    gateway(...directory(), [
      'GET',
      history,
      () => response(200, latestHistory),
    ]);
    const { user } = open('/chat/', session);
    expect(await screen.findByText(message().content)).toBeVisible();
    const socket = await currentSocket();
    expect(io).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({
        auth: { token: session.accessToken },
        transports: ['websocket'],
      }),
    );
    await socket.authenticate();
    expect(socket.emitWithAck).toHaveBeenCalledWith('joinRoom', {
      roomId: course._id,
    });
    expect(screen.getByText('Live')).toBeVisible();
    const input = screen.getByRole('textbox', { name: 'Write a message' });
    await user.type(input, `  ${ownMessage.content}  `);
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(
      socket.emitWithAck.mock.calls.filter(([name]) => name === 'sendMessage'),
    ).toEqual([
      ['sendMessage', { roomId: course._id, content: ownMessage.content }],
    ]);
    expect(input).toHaveValue('');
    await socket.receive('newMessage', ownMessage);
    await socket.receive('newMessage', ownMessage);
    latestHistory = [message(), ownMessage];
    await socket.drop();
    expect(screen.getByText('Offline')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    await socket.authenticate();
    expect(screen.getAllByText(ownMessage.content)).toHaveLength(1);
  });

  it('rejoins after a connection failure and removes stale history after reconnect', async () => {
    let latestHistory = [message()];
    gateway(...directory(), [
      'GET',
      history,
      () => response(200, latestHistory),
    ]);
    const { user } = open();
    expect(await screen.findByText(message().content)).toBeVisible();
    const socket = await currentSocket();
    await socket.drop('connect_error');
    await user.click(screen.getByRole('button', { name: 'Reconnect' }));
    expect(socket.connect).toHaveBeenCalledTimes(2);
    await socket.authenticate();
    await socket.drop();
    latestHistory = [ownMessage];
    await socket.authenticate();
    await waitFor(() =>
      expect(screen.queryByText(message().content)).not.toBeInTheDocument(),
    );
    expect(screen.getByText(ownMessage.content)).toBeVisible();
    expect(
      socket.emitWithAck.mock.calls.filter(([name]) => name === 'joinRoom'),
    ).toHaveLength(2);
  });

  it('keeps live messages and tombstones when an in-flight history response arrives', async () => {
    const old = message();
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    gateway(...directory(), [
      'GET',
      history,
      async () => {
        await pending;
        return response(200, [old, ownMessage]);
      },
    ]);
    open();
    const socket = await currentSocket();
    await socket.authenticate();
    await socket.receive('newMessage', ownMessage);
    await socket.receive('messageDeleted', {
      roomId: course._id,
      messageId: old._id,
    });
    release();
    await waitFor(() =>
      expect(
        screen.queryByRole('status', { name: 'Loading message history' }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getAllByText(ownMessage.content)).toHaveLength(1);
    expect(screen.queryByText(old.content)).not.toBeInTheDocument();
  });

  it('asks for confirmation, deletes only an owned message and applies remote deletion events', async () => {
    const other = message();
    const deletion = { roomId: course._id, messageId: ownMessage._id };
    const calls = gateway(
      ...directory(),
      ['GET', history, [200, [other, ownMessage]]],
      [
        'DELETE',
        `/api/chat/messages/${ownMessage._id}`,
        [200, { success: true, ...deletion }],
      ],
    );
    const { user } = open();
    expect(await screen.findByText(other.content)).toBeVisible();
    expect(
      screen.getAllByRole('button', { name: 'Delete message' }),
    ).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Delete message' }));
    expect(
      screen.getByRole('dialog', { name: 'Confirm message deletion' }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(calls.some(({ method }) => method === 'DELETE')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Delete message' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(screen.queryByText(ownMessage.content)).not.toBeInTheDocument(),
    );
    expect(calls.find(({ method }) => method === 'DELETE')?.path).toContain(
      ownMessage._id,
    );
    const socket = await currentSocket();
    await socket.receive('messageDeleted', {
      roomId: course._id,
      messageId: other._id,
    });
    expect(screen.queryByText(other.content)).not.toBeInTheDocument();
    await socket.receive('newMessage', other);
    expect(screen.queryByText(other.content)).not.toBeInTheDocument();
  });

  it('lets a room member with admin and student roles delete another author’s message', async () => {
    const other = message();
    const calls = gateway(
      ...directory(),
      ['GET', history, [200, [other]]],
      [
        'DELETE',
        `/api/chat/messages/${other._id}`,
        [
          200,
          {
            success: true,
            roomId: course._id,
            messageId: other._id,
          },
        ],
      ],
    );
    const { user } = open('/chat/', login(['student', 'admin']));
    await user.click(
      await screen.findByRole('button', { name: 'Delete message' }),
    );
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(screen.queryByText(other.content)).not.toBeInTheDocument(),
    );
    expect(calls.find(({ method }) => method === 'DELETE')?.path).toContain(
      other._id,
    );
  });

  it('ignores socket events from another room and removes listeners on switch and unmount', async () => {
    gateway(
      ...directory([course, subgroup]),
      ['GET', history, [200, []]],
      ['GET', `/api/chat/messages/${subgroup._id}`, [200, []]],
    );
    const { user, unmount } = open();
    expect(
      await screen.findByRole('heading', { name: course.name }),
    ).toBeVisible();
    const old = await currentSocket();
    expect(sockets.length).toBeGreaterThan(1);
    expect(
      sockets
        .slice(0, -1)
        .every(
          (socket) =>
            [...socket.listeners.values()].every(
              (listeners) => !listeners.size,
            ) && socket.disconnect.mock.calls.length === 1,
        ),
    ).toBe(true);
    expect(old.listeners.get('newMessage')?.size).toBe(1);
    await old.authenticate();
    await old.receive('newMessage', message({ roomId: subgroup._id }));
    expect(screen.queryByText(message().content)).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: subgroup.name }));
    expect(
      await screen.findByRole('heading', { name: subgroup.name }),
    ).toBeVisible();
    expect(old.emit).toHaveBeenCalledWith('leaveRoom', { roomId: course._id });
    expect(
      [...old.listeners.values()].every((listeners) => !listeners.size),
    ).toBe(true);
    const active = await currentSocket();
    expect(active).not.toBe(old);
    unmount();
    expect(active.disconnect).toHaveBeenCalled();
    expect(
      [...active.listeners.values()].every((listeners) => !listeners.size),
    ).toBe(true);
  });
});
