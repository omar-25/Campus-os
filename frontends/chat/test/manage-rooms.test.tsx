import type { Role } from '@campus-os/web-session';
import { screen, waitFor, within } from '@testing-library/react';
import { io } from 'socket.io-client';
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

let socket: TestSocket;
beforeEach(() => {
  vi.mocked(io).mockImplementation(() => {
    socket = new TestSocket();
    return socket as unknown as ReturnType<typeof io>;
  });
});

const base = '/api/chat/admin/rooms';
const roomPath = `${base}/${course._id}`;
const account = {
  studentId: 'student-01',
  muted: false,
  online: false,
  displayName: 'Test Member',
  joinedAt: '2026-12-17T10:00:00.000Z',
};

describe('Manage Rooms', () => {
  it.each<[string, Role[], string, boolean]>([
    ['student-only', ['student'], '/chat/rooms', false],
    ['admin-only', ['admin'], '/chat/manage', true],
    ['combined-role', ['student', 'admin'], '/chat/rooms', true],
  ])(
    'routes Chat from its sidebar for a %s account',
    async (_label, roles, destination, canManage) => {
      gateway(...directory([]), ['GET', base, [200, []]]);
      const { user } = open('/chat/rooms', login(roles));
      const nav = within(screen.getByRole('navigation', { name: 'Main' }));
      const chat = nav.getByRole('link', { name: 'Chat' });
      const group = nav.getByRole('group', { name: 'Chat' });
      expect(group).toHaveClass('nav-children');
      const children = within(group);
      const courseRooms = children.queryByRole('link', {
        name: 'Course Rooms',
      });
      const management = children.queryByRole('link', { name: 'Manage Rooms' });
      expect(chat).toHaveAttribute('href', destination);
      expect(chat).toHaveClass('active');
      expect(group.previousElementSibling).toBe(chat);
      if (canManage) expect(management).toHaveAttribute('href', '/chat/manage');
      else expect(management).not.toBeInTheDocument();

      await user.click(chat);
      if (destination === '/chat/manage') {
        expect(
          await screen.findByRole('heading', { name: 'Manage Rooms' }),
        ).toBeVisible();
        expect(courseRooms).not.toBeInTheDocument();
        expect(management).toHaveClass('active');
        expect(management).toHaveAttribute('aria-current', 'page');
        return;
      }
      expect(
        await screen.findByRole('button', { name: 'Join CS425' }),
      ).toBeVisible();
      expect(courseRooms).toHaveClass('active');
      expect(courseRooms).toHaveAttribute('aria-current', 'page');
      if (!management) return;
      await user.click(management);
      expect(
        await screen.findByRole('heading', { name: 'Manage Rooms' }),
      ).toBeVisible();
      expect(chat).toHaveClass('active');
      expect(courseRooms).not.toHaveClass('active');
      expect(management).toHaveClass('active');
      await user.click(children.getByRole('link', { name: 'Course Rooms' }));
      expect(
        await screen.findByRole('button', { name: 'Join CS425' }),
      ).toBeVisible();
    },
  );

  it('keeps the sidebar item and management endpoints out of the student flow', async () => {
    const calls = gateway(...directory([], []));
    open('/chat/manage');
    expect(
      await screen.findByText('You have no courses available.'),
    ).toBeVisible();
    expect(
      screen.queryByRole('link', { name: 'Manage Rooms' }),
    ).not.toBeInTheDocument();
    expect(calls.some(({ path }) => path.startsWith(base))).toBe(false);
  });

  it('keeps the subgroup request queue away from students', async () => {
    const calls = gateway(...directory([], []));
    open('/chat/subgroup-requests');
    expect(
      await screen.findByText('You have no courses available.'),
    ).toBeVisible();
    expect(
      screen.queryByRole('link', { name: 'Subgroup Requests' }),
    ).not.toBeInTheDocument();
    expect(calls.some(({ path }) => path.startsWith(base))).toBe(false);
  });

  it('reviews requests from the nested admin page and updates the pending count', async () => {
    const pending = [
      {
        _id: 'first',
        name: 'Study group',
        courseId: 'CS425',
        studentId: 'ST001',
        description: 'Exam review',
      },
      {
        _id: 'second',
        name: 'Lab group',
        courseId: 'CS425',
        studentId: 'ST002',
        description: '',
      },
    ];
    let remaining = [...pending];
    const calls = gateway(
      ['GET', base, [200, []]],
      ['GET', `${base}/subgroup-requests`, () => response(200, remaining)],
      [
        'POST',
        `${base}/subgroup-requests/first/approve`,
        () => {
          remaining = remaining.filter(({ _id }) => _id !== 'first');
          return response(201, { status: 'approved' });
        },
      ],
      [
        'POST',
        `${base}/subgroup-requests/second/reject`,
        () => {
          remaining = [];
          return response(201, { status: 'rejected' });
        },
      ],
    );
    const { user } = open('/chat/manage', login(['admin']));
    const nav = within(screen.getByRole('group', { name: 'Chat' }));
    await user.click(nav.getByRole('link', { name: 'Subgroup Requests' }));
    expect(
      await screen.findByRole('heading', { name: 'Pending · 2' }),
    ).toBeVisible();
    const first = screen
      .getByRole('heading', { name: 'Study group' })
      .closest('li')!;
    await user.click(within(first).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Study group approved.')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Pending · 1' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    const submit = screen.getByRole('button', { name: 'Reject request' });
    expect(submit).toBeDisabled();
    await user.type(
      screen.getByLabelText('Rejection reason'),
      '  Already exists  ',
    );
    await user.click(submit);
    expect(await screen.findByText('Lab group rejected.')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Pending · 0' })).toBeVisible();
    expect(
      calls.find(({ path }) => path.endsWith('/second/reject'))?.body,
    ).toEqual({ reason: 'Already exists' });
  });

  it('creates and edits a subgroup in Manage Rooms without using the student request endpoint', async () => {
    let rooms = [course];
    const created = { ...subgroup, name: 'Lab prep' };
    const path = `${base}/${created._id}`;
    const management = `${base}/subgroups/${created._id}`;
    const calls = gateway(
      ['GET', base, () => response(200, rooms)],
      ['GET', `${roomPath}/members`, [200, []]],
      ['GET', `${roomPath}/messages`, [200, []]],
      ['GET', `${path}/members`, [200, []]],
      ['GET', `${path}/messages`, [200, []]],
      [
        'POST',
        `${base}/subgroups`,
        () => {
          rooms = [course, created];
          return response(201, created);
        },
      ],
      [
        'PATCH',
        management,
        () => {
          rooms = [course, { ...created, name: 'Lab review' }];
          return response(200, rooms[1]);
        },
      ],
      [
        'DELETE',
        management,
        () => {
          rooms = [course];
          return response(200, { roomIds: [created._id] });
        },
      ],
    );
    const { user } = open(`/chat/manage/${course._id}`, login(['admin']));
    const selectedCourse = (
      await screen.findByRole('link', { name: course.name })
    ).closest('li')!;
    const create = within(selectedCourse).getByRole('button', {
      name: 'Create subgroup',
    });
    expect(create).toBeVisible();
    await user.click(create);
    await user.type(screen.getByLabelText('Subgroup name'), created.name);
    await user.click(screen.getByRole('button', { name: 'Create subgroup' }));
    expect(
      await screen.findByRole('heading', { name: created.name }),
    ).toBeVisible();
    expect(calls.find(({ method }) => method === 'POST')).toMatchObject({
      path: `${base}/subgroups`,
      body: { parentRoomId: course._id, name: created.name, description: '' },
    });
    await user.click(screen.getByRole('button', { name: 'Room settings' }));
    await user.clear(screen.getByLabelText('Room name'));
    await user.type(screen.getByLabelText('Room name'), 'Lab review');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByRole('heading', { name: 'Lab review' }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Delete room' }));
    await user.click(
      within(
        screen.getByRole('dialog', { name: 'Confirm delete room' }),
      ).getByRole('button', { name: 'Delete room' }),
    );
    expect(await screen.findByText('Subgroup deleted.')).toBeVisible();
    expect(screen.getByRole('link', { name: course.name })).toBeVisible();
  });

  it('creates an empty-list course room and opens its details', async () => {
    let rooms: (typeof course)[] = [];
    const calls = gateway(
      ['GET', base, () => response(200, rooms)],
      [
        'POST',
        base,
        () => {
          rooms = [course];
          return response(201, course);
        },
      ],
      ['GET', `${roomPath}/members`, [200, []]],
      ['GET', `${roomPath}/messages`, [200, []]],
    );
    const { user } = open('/chat/', login(['admin']));
    expect(await screen.findByText('No rooms yet.')).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: 'Create course room' }),
    );
    await user.type(screen.getByLabelText('Course code'), 'CS425');
    await user.type(screen.getByLabelText('Room name'), course.name);
    await user.type(screen.getByLabelText('Description'), 'Course discussion');
    await user.click(screen.getByRole('button', { name: 'Create room' }));
    expect(await screen.findByText('Course room created.')).toBeVisible();
    expect(
      await screen.findByRole('heading', { name: course.name }),
    ).toBeVisible();
    expect(calls.find(({ method }) => method === 'POST')?.body).toEqual({
      courseId: 'CS425',
      name: course.name,
      description: 'Course discussion',
    });
  });

  it('edits room details and confirms a room deletion before sending the request', async () => {
    let rooms = [course];
    const calls = gateway(
      ['GET', base, () => response(200, rooms)],
      [
        'PATCH',
        roomPath,
        () => {
          rooms = [{ ...course, name: 'Renamed' }];
          return response(200, rooms[0]);
        },
      ],
      [
        'DELETE',
        roomPath,
        () => {
          rooms = [];
          return response(200, { roomIds: [course._id] });
        },
      ],
      ['GET', `${roomPath}/members`, [200, []]],
      ['GET', `${roomPath}/messages`, [200, []]],
    );
    const { user } = open(`/chat/manage/${course._id}`, login(['admin']));
    await user.click(
      await screen.findByRole('button', { name: 'Room settings' }),
    );
    const input = await screen.findByLabelText('Room name');
    await user.clear(input);
    await user.type(input, 'Renamed');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByRole('heading', { name: 'Renamed' }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Delete room' }));
    let confirmation = within(
      screen.getByRole('dialog', { name: 'Confirm delete room' }),
    );
    expect(
      confirmation.getByText(/its subgroups, messages and memberships/),
    ).toBeVisible();
    await user.click(confirmation.getByRole('button', { name: 'Cancel' }));
    expect(calls.some(({ method }) => method === 'DELETE')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Delete room' }));
    confirmation = within(
      screen.getByRole('dialog', { name: 'Confirm delete room' }),
    );
    await user.click(confirmation.getByRole('button', { name: 'Delete room' }));
    expect(await screen.findByText('Course room deleted.')).toBeVisible();
  });

  it('mutes and unmutes, then confirms a kick and a message deletion', async () => {
    let members = [account];
    let messages = [message()];
    const memberPath = `${roomPath}/members/${account.studentId}`;
    const calls = gateway(
      ['GET', base, [200, [course]]],
      ['GET', `${roomPath}/members`, () => response(200, members)],
      ['GET', `${roomPath}/messages`, () => response(200, messages)],
      [
        'PATCH',
        memberPath,
        () => {
          members = [{ ...account, muted: !members[0].muted }];
          return response(200, members[0]);
        },
      ],
      [
        'DELETE',
        memberPath,
        () => {
          members = [];
          return response(200, { roomIds: [course._id] });
        },
      ],
      [
        'DELETE',
        `/api/chat/messages/${messages[0]._id}`,
        () => {
          messages = [];
          return response(200, {
            success: true,
            roomId: course._id,
            messageId: removedId,
          });
        },
      ],
    );
    const removedId = messages[0]._id;
    const { user } = open(`/chat/manage/${course._id}`, login(['admin']));
    const menu = () =>
      screen.findByRole('button', { name: 'Actions for Test Member' });
    await user.click(await menu());
    await user.click(await screen.findByRole('button', { name: 'Mute' }));
    await screen.findByText('Member muted.');
    await user.click(await menu());
    await user.click(await screen.findByRole('button', { name: 'Unmute' }));
    await screen.findByText('Member unmuted.');
    await user.click(await menu());
    await user.click(await screen.findByRole('button', { name: 'Kick' }));
    await user.click(
      within(
        screen.getByRole('dialog', { name: 'Confirm kick member' }),
      ).getByRole('button', { name: 'Kick member' }),
    );
    expect(await screen.findByText('No members yet.')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Delete message' }));
    await user.click(
      within(
        screen.getByRole('dialog', { name: 'Confirm message deletion' }),
      ).getByRole('button', { name: 'Delete' }),
    );
    await waitFor(() =>
      expect(screen.getByText('No messages yet.')).toBeVisible(),
    );
    expect(
      calls.filter(({ method }) => method === 'PATCH').map(({ body }) => body),
    ).toEqual([{ muted: true }, { muted: false }]);
  });

  it('shows a nested subgroup and lets an admin grant access and participate in its live conversation', async () => {
    const path = `${base}/${subgroup._id}`;
    const registered = {
      id: '6a0000000000000000000001',
      name: 'Registered Student',
      email: 'registered@example.com',
    };
    const member = {
      studentId: registered.id,
      displayName: registered.name,
      muted: false,
      online: true,
      joinedAt: account.joinedAt,
    };
    const calls = gateway(
      ['GET', base, [200, [course, subgroup]]],
      ['GET', `${path}/members`, [200, []]],
      ['GET', `${path}/messages`, [200, []]],
      [
        'GET',
        `${base}/accounts/search?email=registered%40example.com`,
        [200, registered],
      ],
      ['POST', `${path}/members`, [201, member]],
    );
    const { user } = open(`/chat/manage/${subgroup._id}`, login(['admin']));
    const list = (
      await screen.findByRole('link', { name: course.name })
    ).closest('li')!;
    expect(within(list).getByRole('link', { name: subgroup.name })).toHaveClass(
      'selected',
    );
    await socket.authenticate();
    await user.click(screen.getByRole('button', { name: 'Add member' }));
    await user.type(
      screen.getByLabelText('Exact account email'),
      registered.email,
    );
    await user.click(screen.getByRole('button', { name: 'Find account' }));
    expect(await screen.findByText(registered.name)).toBeVisible();
    expect(calls.some(({ method }) => method === 'POST')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Grant room access' }));
    await screen.findByText('Room access granted.');
    expect(calls.find(({ method }) => method === 'POST')?.body).toEqual({
      accountId: registered.id,
    });
    await socket.receive('roomMembersChanged', {
      roomId: subgroup._id,
      members: [member],
    });
    expect(
      within(screen.getByRole('region', { name: 'Online members' })).getByText(
        registered.name,
      ),
    ).toBeVisible();
    await socket.receive('roomPresenceChanged', {
      roomId: subgroup._id,
      studentId: registered.id,
      online: false,
    });
    expect(
      within(screen.getByRole('region', { name: 'Offline members' })).getByText(
        registered.name,
      ),
    ).toBeVisible();
    await user.type(
      screen.getByRole('textbox', { name: 'Write a message' }),
      'Hello from admin',
    );
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(socket.emitWithAck).toHaveBeenCalledWith('sendMessage', {
      roomId: subgroup._id,
      content: 'Hello from admin',
    });
  });
});
