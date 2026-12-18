import { useSession } from '@campus-os/web-session';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { api } from './api';
import { ComplaintHistory, shortDate, StatusBadge } from './complaint-details';
import { categories, statuses } from './types';
import type { AdminComplaint, Status } from './types';

type Queue = 'open' | 'resolved';
type Feedback = { text: string; error?: boolean };

const following: Partial<Record<Status, Status>> = {
  open: 'in_progress',
  in_progress: 'resolved',
};

function AdminDetail({
  complaint,
  refresh,
}: {
  complaint: AdminComplaint;
  refresh: (target?: Queue) => Promise<void>;
}) {
  const { withToken } = useSession();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [saving, setSaving] = useState(false);
  const [nextStatus, setNextStatus] = useState<Status | ''>('');
  const next = following[complaint.status];
  async function update(
    save: (token: string) => Promise<AdminComplaint>,
    success: string,
    target?: Queue,
  ) {
    setSaving(true);
    setFeedback(null);
    try {
      await withToken(save);
      setFeedback({ text: success });
      await refresh(target);
      return true;
    } catch (error) {
      setFeedback({
        text:
          error instanceof Error
            ? error.message
            : 'Could not update the complaint.',
        error: true,
      });
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const message = String(new FormData(form).get('message') ?? '');
    if (
      await update(
        (token) => api.reply(token, complaint.id, message),
        'Reply sent.',
      )
    )
      form.reset();
  }

  async function updateStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!nextStatus) return;
    if (
      await update(
        (token) => api.status(token, complaint.id, nextStatus),
        'Status updated.',
        nextStatus === 'resolved' ? 'resolved' : undefined,
      )
    ) {
      setNextStatus('');
    }
  }

  return (
    <section className="card" aria-labelledby="admin-detail">
      <div className="detail-heading">
        <h2 id="admin-detail">{complaint.subject}</h2>
        <StatusBadge status={complaint.status} />
      </div>
      <p className="detail-meta">
        {categories[complaint.category]}
        {complaint.courseCode && ' · ' + complaint.courseCode} · Sent{' '}
        {shortDate(complaint.createdAt)}
      </p>
      <p className="description">{complaint.description}</p>
      <form
        id="complaint-status-form"
        className="complaint-form status-form"
        onSubmit={updateStatus}
      >
        <div className="field">
          <label htmlFor="complaint-status">Status</label>
          <select
            id="complaint-status"
            value={nextStatus}
            onChange={(event) =>
              setNextStatus(event.target.value as Status | '')
            }
            disabled={!next || saving}
          >
            <option value="">{statuses[complaint.status]}</option>
            {next && <option value={next}>{statuses[next]}</option>}
          </select>
        </div>
      </form>
      <form className="complaint-form reply-form" onSubmit={sendReply}>
        <label>
          Reply to the student
          <textarea
            name="message"
            required
            rows={4}
            maxLength={5000}
            placeholder="Write a reply"
          />
        </label>
        {feedback && (
          <p
            role={feedback.error ? 'alert' : 'status'}
            className={feedback.error ? 'notice notice-error' : 'notice'}
          >
            {feedback.text}
          </p>
        )}
        <div className="actions">
          <button type="submit" className="button" disabled={saving}>
            Send reply
          </button>
          {next && (
            <button
              type="submit"
              form="complaint-status-form"
              className="button button-outline"
              disabled={!nextStatus || saving}
            >
              Update status
            </button>
          )}
        </div>
      </form>
      {complaint.replies.length > 0 && (
        <ComplaintHistory complaint={complaint} />
      )}
    </section>
  );
}

export function AdminComplaints({
  complaints,
  reload,
}: {
  complaints: AdminComplaint[];
  reload: () => Promise<void>;
}) {
  const [queue, setQueue] = useState<Queue>('open');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const entries = complaints.filter((item) =>
    queue === 'resolved'
      ? item.status === 'resolved'
      : item.status !== 'resolved',
  );
  const selected = entries.find((item) => item.id === selectedId) ?? entries[0];

  async function refresh(target?: Queue) {
    await reload();
    if (target && selected) {
      setSelectedId(selected.id);
      setQueue(target);
    }
  }

  return (
    <div className="complaint-grid admin-grid">
      <section className="card" aria-labelledby="queue-heading">
        <div className="queue-heading">
          <h2 id="queue-heading">
            {queue === 'open' ? 'Open complaints' : 'Resolved complaints'}
          </h2>
          <div className="filters" aria-label="Complaint status filter">
            <button
              type="button"
              className="button button-outline"
              aria-pressed={queue === 'open'}
              onClick={() => setQueue('open')}
            >
              Open
            </button>
            <button
              type="button"
              className="button button-outline"
              aria-pressed={queue === 'resolved'}
              onClick={() => setQueue('resolved')}
            >
              Resolved
            </button>
          </div>
        </div>
        {entries.length === 0 ? (
          <p className="muted empty">No {queue} complaints.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Subject</th>
                  <th scope="col">Category</th>
                  <th scope="col">Student</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((item) => (
                  <tr
                    key={item.id}
                    className={
                      item.id === selected?.id ? 'selected-row' : undefined
                    }
                  >
                    <td>
                      <button
                        type="button"
                        className="text-button table-link"
                        aria-pressed={item.id === selected?.id}
                        onClick={() => setSelectedId(item.id)}
                      >
                        {item.subject}
                      </button>
                    </td>
                    <td>{categories[item.category]}</td>
                    <td>{item.studentId ?? 'Anonymous'}</td>
                    <td>
                      <StatusBadge status={item.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {selected && (
        <AdminDetail key={selected.id} complaint={selected} refresh={refresh} />
      )}
    </div>
  );
}
