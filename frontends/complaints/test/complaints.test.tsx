import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { leave } from '../src/leave';
import type { Complaint } from '../src/types';
import { gateway, login, open } from './support';

const complaint: Complaint = {
  id: '123',
  category: 'courses',
  courseCode: 'CS425',
  subject: 'Course materials',
  description: 'The practice exercises are missing.',
  anonymous: true,
  status: 'open',
  replies: [],
  createdAt: '2026-12-16T12:00:00.000Z',
  updatedAt: '2026-12-16T12:00:00.000Z',
};

function paused(signal?: AbortSignal | null) {
  return new Promise<[number]>((resolve) => {
    if (signal?.aborted) resolve([204]);
    else
      signal?.addEventListener('abort', () => resolve([204]), { once: true });
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('Complaints integration', () => {
  it('returns signed-out visitors to their requested page after signing in', async () => {
    const redirect = vi.spyOn(leave, 'to').mockImplementation(() => {});
    const calls = gateway(() => [401]);
    open('/admin?from=home', null);
    await waitFor(() =>
      expect(redirect).toHaveBeenCalledWith(
        '/signin?next=%2Fcomplaints%2Fadmin%3Ffrom%3Dhome',
      ),
    );
    expect(calls).toHaveLength(0);
  });

  it('lets a student submit an anonymous course complaint and receives admin replies', async () => {
    let submitted = false;
    let delivered = false;
    const calls = gateway(({ method, query }, signal) => {
      if (method === 'POST') {
        submitted = true;
        return [201, complaint];
      }
      if (!query)
        return [
          200,
          {
            complaints: submitted ? [complaint] : [],
            revision: submitted ? 'created' : 'empty',
          },
        ];
      if (query === '?revision=created' && !delivered) {
        delivered = true;
        return [
          200,
          {
            complaints: [
              {
                ...complaint,
                status: 'in_progress',
                replies: [
                  {
                    id: 'reply-1',
                    message: 'The exercises are available now.',
                    createdAt: complaint.createdAt,
                  },
                ],
              },
            ],
            revision: 'replied',
          },
        ];
      }
      return paused(signal);
    });
    const session = login();
    const user = open('/admin', session);
    const form = await screen.findByRole('region', { name: 'New complaint' });
    expect(
      screen.queryByRole('link', { name: 'Complaint queue' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'My complaints' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Deadlines' })).toHaveAttribute(
      'href',
      '/deadlines/',
    );
    await user.selectOptions(
      within(form).getByLabelText('Category'),
      'courses',
    );
    expect(within(form).getByLabelText('Course code')).toBeRequired();
    await user.type(within(form).getByLabelText('Course code'), 'CS425');
    await user.type(within(form).getByLabelText('Subject'), complaint.subject);
    await user.type(
      within(form).getByLabelText('Description'),
      complaint.description,
    );
    await user.click(within(form).getByRole('switch', { name: 'Anonymous' }));
    await user.click(
      within(form).getByRole('button', { name: 'Submit complaint' }),
    );
    expect(await screen.findByText('Complaint submitted.')).toBeInTheDocument();
    expect(
      await screen.findByText('The exercises are available now.'),
    ).toBeInTheDocument();
    expect(calls.find((call) => call.method === 'POST')).toMatchObject({
      path: '/api/complaints',
      headers: { Authorization: 'Bearer ' + session.accessToken },
      body: {
        category: 'courses',
        courseCode: 'CS425',
        subject: complaint.subject,
        anonymous: true,
      },
    });
  });

  it('gives admins the queue and lets them reply to an anonymous complaint', async () => {
    const calls = gateway(({ method }) =>
      method === 'POST'
        ? [201, { ...complaint, studentId: null }]
        : [200, [{ ...complaint, studentId: null }]],
    );
    const user = open('/', login(['admin']));
    const queue = await screen.findByRole('region', {
      name: 'Open complaints',
    });
    expect(within(queue).getByText('Anonymous')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Complaint queue' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'My complaints' }),
    ).not.toBeInTheDocument();
    await user.type(
      screen.getByLabelText('Reply to the student'),
      'We are reviewing this.',
    );
    await user.click(screen.getByRole('button', { name: 'Send reply' }));
    expect(await screen.findByText('Reply sent.')).toBeInTheDocument();
    expect(calls.find((call) => call.method === 'POST')).toMatchObject({
      path: '/api/complaints/admin/123/replies',
      body: { message: 'We are reviewing this.' },
    });
  });

  it('shows a gateway failure and lets the student retry', async () => {
    let available = false;
    gateway(({ query }, signal) => {
      if (query) return paused(signal);
      return available ? [200, { complaints: [], revision: 'empty' }] : [503];
    });
    const user = open('/mine');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Complaints are unavailable.',
    );
    available = true;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByText('You haven’t submitted a complaint yet.'),
    ).toBeInTheDocument();
  });
});
