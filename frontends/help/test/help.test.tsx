import {
  SessionProvider,
  STORAGE_KEY,
  type Role,
} from '@campus-os/web-session';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { App, BASENAME, leave } from '../src/App';
import type { Post, Reply } from '../src/api';

const createdAt = '2026-12-16T10:00:00.000Z';
const question: Post = {
  _id: 'question',
  authorId: 'me',
  title: 'Cloud Computing notes',
  body: 'Looking for the notes from week 3.',
  category: 'QUESTIONS',
  createdAt,
};
const lost: Post = {
  _id: 'lost',
  authorId: 'member-204812',
  title: 'Lost wallet near Hall B',
  body: 'It is black with a small key inside.',
  category: 'LOST_AND_FOUND',
  createdAt,
};
const reply: Reply = {
  _id: 'reply',
  postId: question._id,
  authorId: 'me',
  body: 'My initial reply',
  createdAt,
};
const otherReply: Reply = {
  ...reply,
  _id: 'other',
  authorId: lost.authorId,
  body: 'The notes are on the course page.',
};

function open(
  path = '/help/',
  roles: Role[] | null = ['student'],
  expired = false,
) {
  if (roles)
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        accessToken: `header.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + (expired ? -10 : 3600) }))}.signature`,
        user: {
          id: 'me',
          name: 'Sara Ali',
          roles,
          email: 'sara@example.invalid',
        },
      }),
    );
  return {
    user: userEvent.setup(),
    ...render(
      <SessionProvider>
        <MemoryRouter initialEntries={[path]} basename={BASENAME}>
          <App />
        </MemoryRouter>
      </SessionProvider>,
    ),
  };
}

interface Call {
  method: string;
  path: string;
  body?: unknown;
  authorization: string | null;
}
function gateway(
  ...routes: [
    string,
    string,
    (
      | [number, unknown]
      | ((call: Call) => [number, unknown] | Promise<[number, unknown]>)
    ),
  ][]
) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const address = new URL(url);
      const call = {
        method: init?.method ?? 'GET',
        path: address.pathname + address.search,
        ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}),
        authorization: new Headers(init?.headers).get('Authorization'),
      };
      calls.push(call);
      const match = routes.find(
        ([method, path]) => method === call.method && path === call.path,
      );
      const [status, body] = match
        ? typeof match[2] === 'function'
          ? await match[2](call)
          : match[2]
        : [404, { message: 'Post not found' }];
      return new Response(JSON.stringify(body), { status });
    }),
  );
  return calls;
}

const posts = '/api/help/posts';
const discussion = `${posts}/question`;

it('redirects a signed-out visitor through shared Auth and preserves the return path', async () => {
  const redirect = vi.spyOn(leave, 'to').mockImplementation(() => {});
  const calls = gateway();
  open('/help/posts/question?from=test', null);
  await waitFor(() =>
    expect(redirect).toHaveBeenCalledWith(
      '/signin?next=%2Fhelp%2Fposts%2Fquestion%3Ffrom%3Dtest',
    ),
  );
  expect(calls).toHaveLength(0);
});

it('handles an expired session locally and a rejected token from the Gateway', async () => {
  const first = open('/help/', ['student'], true);
  expect(
    screen.getByRole('heading', { name: 'Session expired' }),
  ).toBeVisible();
  first.unmount();
  gateway(['GET', posts, [401, { message: 'Invalid token' }]]);
  open();
  expect(
    await screen.findByRole('heading', { name: 'Session expired' }),
  ).toBeVisible();
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
});

it('uses nested Help Hub navigation and shows only the student’s content on My Posts', async () => {
  const calls = gateway(['GET', posts, [200, [question, lost]]]);
  const { user } = open();
  const nav = within(screen.getByRole('navigation', { name: 'Main' }));
  const group = nav.getByRole('group', { name: 'Help Hub' });
  expect(group).toHaveClass('nav-children');
  expect(nav.getByRole('link', { name: 'Help Hub' })).toHaveClass('active');
  expect(
    nav.getByRole('link', { name: 'Course Rooms' }).querySelector('svg'),
  ).toHaveClass('lucide-messages-square');
  expect(nav.getByRole('link', { name: 'Chat' })).toHaveAttribute(
    'href',
    '/chat/',
  );
  expect(nav.getByRole('link', { name: 'Food' })).toHaveAttribute(
    'href',
    '/food/',
  );
  expect(await screen.findByRole('link', { name: lost.title })).toBeVisible();
  await user.click(within(group).getByRole('link', { name: 'My Posts' }));
  expect(
    await screen.findByRole('link', { name: question.title }),
  ).toBeVisible();
  expect(
    screen.queryByRole('link', { name: lost.title }),
  ).not.toBeInTheDocument();
  expect(
    calls.every(
      (call) =>
        call.path === posts && call.authorization?.startsWith('Bearer '),
    ),
  ).toBe(true);
});

it('filters categories and combines the current filter with encoded Gateway searches', async () => {
  const calls = gateway(
    ['GET', posts, [200, [question, lost]]],
    ['GET', `${posts}/search?q=lost+%26+found`, [200, [lost]]],
  );
  const { user } = open();
  await screen.findByRole('link', { name: question.title });
  await user.click(screen.getByRole('button', { name: 'Questions' }));
  expect(
    screen.queryByRole('link', { name: lost.title }),
  ).not.toBeInTheDocument();
  await user.type(
    screen.getByRole('searchbox', { name: 'Search posts' }),
    '  lost & found  ',
  );
  await user.click(screen.getByRole('button', { name: 'Search' }));
  expect(await screen.findByText('No matching posts')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Lost & Found' }));
  expect(await screen.findByRole('link', { name: lost.title })).toBeVisible();
  expect(
    calls.some(({ path }) => path === `${posts}/search?q=lost+%26+found`),
  ).toBe(true);
});

it('shows loading, a recoverable error, and an empty feed', async () => {
  let finish!: (result: [number, unknown]) => void;
  let calls = 0;
  gateway([
    'GET',
    posts,
    () =>
      ++calls === 1
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : [200, []],
  ]);
  const { user } = open();
  expect(screen.getByRole('status', { name: 'Loading posts' })).toBeVisible();
  finish([503, {}]);
  expect(await screen.findByRole('alert')).toHaveTextContent('unavailable');
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(
    await screen.findByRole('heading', { name: 'No campus posts yet' }),
  ).toBeVisible();
});

it('opens the composer, rejects whitespace and submits a trimmed post before refreshing the feed', async () => {
  let current: Post[] = [];
  const calls = gateway(
    ['GET', posts, () => [200, current]],
    [
      'POST',
      posts,
      ({ body }) => {
        const created = { ...question, ...(body as object) };
        current = [created];
        return [201, created];
      },
    ],
  );
  const { user } = open();
  const scrollIntoView = vi.fn();
  Object.defineProperty(
    screen.getByRole('region', { name: 'Ask the campus' }),
    'scrollIntoView',
    {
      value: scrollIntoView,
    },
  );
  await user.click(screen.getByRole('button', { name: 'Ask campus' }));
  expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  expect(screen.getByLabelText('Title')).toHaveFocus();
  await user.type(screen.getByLabelText('Title'), '   ');
  await user.type(
    screen.getByLabelText('Details'),
    '  Found by the entrance.  ',
  );
  await user.click(screen.getByRole('button', { name: 'Post' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Enter a title');
  expect(calls.some(({ method }) => method === 'POST')).toBe(false);
  await user.clear(screen.getByLabelText('Title'));
  await user.type(screen.getByLabelText('Title'), '  Found key  ');
  await user.selectOptions(screen.getByLabelText('Type'), 'LOST_AND_FOUND');
  await user.click(screen.getByRole('button', { name: 'Post' }));
  expect(await screen.findByRole('link', { name: 'Found key' })).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('Your post is live.');
  expect(calls.find(({ method }) => method === 'POST')?.body).toEqual({
    title: 'Found key',
    body: 'Found by the entrance.',
    category: 'LOST_AND_FOUND',
  });
});

it('opens another student’s discussion and refreshes chronological replies after posting', async () => {
  const target = { ...question, authorId: lost.authorId };
  let replies = [reply, otherReply];
  const calls = gateway(
    ['GET', posts, [200, [target]]],
    ['GET', discussion, [200, target]],
    ['GET', `${discussion}/replies`, () => [200, replies]],
    [
      'POST',
      `${discussion}/replies`,
      ({ body }) => {
        const created = { ...reply, ...(body as object), _id: 'new' };
        replies = [...replies, created];
        return [201, created];
      },
    ],
  );
  const { user } = open();
  const title = await screen.findByRole('link', { name: target.title });
  const action = screen.getByRole('link', {
    name: `View discussion: ${target.title}`,
  });
  expect(action).toHaveAttribute('href', title.getAttribute('href'));
  await user.click(action);
  const back = screen.getByRole('link', { name: 'Back to Browse Posts' });
  expect(back).toHaveFocus();
  expect(
    await screen.findByRole('heading', { name: question.title }),
  ).toBeVisible();
  expect(screen.getByText(target.body)).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Delete post' }),
  ).not.toBeInTheDocument();
  expect(
    within(screen.getByRole('region', { name: 'Replies (2)' }))
      .getAllByRole('article')
      .map((entry) => entry.textContent),
  ).toEqual([
    expect.stringContaining(reply.body),
    expect.stringContaining(otherReply.body),
  ]);
  expect(screen.getAllByRole('button', { name: 'Delete reply' })).toHaveLength(
    1,
  );
  await user.type(
    screen.getByLabelText('Your reply'),
    '  Thanks for helping! ',
  );
  await user.click(screen.getByRole('button', { name: 'Post reply' }));
  expect(await screen.findByText('Thanks for helping!')).toBeVisible();
  expect(screen.getByRole('region', { name: 'Replies (3)' })).toBeVisible();
  expect(calls.find(({ method }) => method === 'POST')?.body).toEqual({
    body: 'Thanks for helping!',
  });
  await user.click(back);
  expect(await screen.findByRole('link', { name: target.title })).toBeVisible();
});

it.each(['student', 'admin'] as const)(
  'allows a %s to confirm eligible post and reply deletions',
  async (role) => {
    const target =
      role === 'admin' ? { ...question, authorId: lost.authorId } : question;
    const removable = role === 'admin' ? otherReply : reply;
    let replies = [removable];
    let replyDeleteAttempts = 0;
    const calls = gateway(
      ['GET', discussion, [200, target]],
      ['GET', `${discussion}/replies`, () => [200, replies]],
      [
        'DELETE',
        `/api/help/replies/${removable._id}`,
        () => {
          if (++replyDeleteAttempts === 1)
            return [409, { message: 'Please retry.' }];
          replies = [];
          return [200, { success: true }];
        },
      ],
      ['DELETE', discussion, [200, { success: true }]],
      ['GET', posts, [200, []]],
    );
    const { user } = open('/help/posts/question', [role]);
    if (role === 'admin') {
      expect(
        await screen.findByRole('heading', { name: question.title }),
      ).toBeVisible();
      expect(
        screen.queryByRole('button', { name: 'Post reply' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: 'My Posts' }),
      ).not.toBeInTheDocument();
    }
    await user.click(
      await screen.findByRole('button', { name: 'Delete reply' }),
    );
    let dialog = within(screen.getByRole('dialog', { name: 'Delete reply?' }));
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(calls.some(({ method }) => method === 'DELETE')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Delete reply' }));
    dialog = within(screen.getByRole('dialog', { name: 'Delete reply?' }));
    await user.click(dialog.getByRole('button', { name: 'Delete' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('Please retry.');
    await user.click(dialog.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('No replies yet.')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Reply deleted.');
    await user.click(screen.getByRole('button', { name: 'Delete post' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Delete post?' })).getByRole(
        'button',
        { name: 'Delete' },
      ),
    );
    expect(await screen.findByText('Post deleted.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Ask campus' }) != null).toBe(
      role === 'student',
    );
  },
);

it('keeps an administrator on the browse and moderation flow when My Posts is opened directly', async () => {
  gateway(['GET', posts, [200, [question]]]);
  open('/help/my-posts', ['admin']);
  expect(
    await screen.findByRole('link', { name: question.title }),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Ask campus' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: 'My Posts' }),
  ).not.toBeInTheDocument();
});

it('lets a non-moderator read but does not reveal delete controls for other students', async () => {
  gateway(
    ['GET', discussion, [200, { ...question, authorId: lost.authorId }]],
    ['GET', `${discussion}/replies`, [200, [otherReply]]],
  );
  open('/help/posts/question');
  expect(await screen.findByText(otherReply.body)).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Delete post' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Delete reply' }),
  ).not.toBeInTheDocument();
});
