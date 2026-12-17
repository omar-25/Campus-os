import { useSession } from '@campus-os/web-session';
import { BellRing, Pencil } from 'lucide-react';
import { useState } from 'react';
import { api, type Deadline } from '../api';
import { DeadlineEditor } from '../components/DeadlineEditor';
import { useLoad } from '../use-load';

const day = 24 * 60 * 60 * 1000;
const dateTime = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

function timing(deadline: Deadline, now: number) {
  const remaining = Date.parse(deadline.dueAt) - now;
  if (deadline.completedAt) return { text: 'Done', tone: 'done' };
  if (remaining <= 0) return { text: 'Overdue', tone: 'urgent' };
  if (remaining <= day) return { text: 'Due within 24h', tone: 'urgent' };
  return {
    text: 'In ' + Math.ceil(remaining / day) + ' days',
    tone: 'upcoming',
  };
}

interface SectionProps {
  title: string;
  items: Deadline[];
  now: number;
  busy: boolean;
  empty?: string;
  onEdit: (deadline: Deadline) => void;
  onToggle: (deadline: Deadline) => void;
}

function DeadlineSection({
  title,
  items,
  now,
  busy,
  empty,
  onEdit,
  onToggle,
}: SectionProps) {
  return (
    <section className="deadline-section">
      <h2>{title}</h2>
      {items.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <ul className="deadline-list">
          {items.map((deadline) => {
            const status = timing(deadline, now);
            return (
              <li className="deadline-row" key={deadline.id}>
                <input
                  type="checkbox"
                  aria-label={
                    'Mark ' +
                    deadline.title +
                    (deadline.completedAt ? ' unfinished' : ' done')
                  }
                  checked={Boolean(deadline.completedAt)}
                  disabled={busy}
                  onChange={() => onToggle(deadline)}
                />
                <div className="deadline-name">
                  <strong>{deadline.title}</strong>
                  <span className="muted">{deadline.course}</span>
                </div>
                <span className={'chip deadline-' + status.tone}>
                  <time
                    dateTime={deadline.dueAt}
                    title={dateTime.format(new Date(deadline.dueAt))}
                  >
                    {status.text}
                  </time>
                </span>
                <button
                  className="icon-button"
                  type="button"
                  aria-label={'Edit ' + deadline.title}
                  onClick={() => onEdit(deadline)}
                  disabled={busy}
                >
                  <Pencil size={16} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function DeadlineBoard() {
  const { withToken } = useSession();
  const deadlines = useLoad(api.list, [withToken], 15_000);
  const [editor, setEditor] = useState<{ deadline: Deadline | null } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState('');
  const now = Date.now();
  const open =
    deadlines.data?.filter((deadline) => !deadline.completedAt) ?? [];
  const overdue = open.filter((deadline) => Date.parse(deadline.dueAt) <= now);
  const dueSoon = open.filter(
    (deadline) =>
      Date.parse(deadline.dueAt) > now &&
      Date.parse(deadline.dueAt) < now + 7 * day,
  );
  const later = open.filter(
    (deadline) => Date.parse(deadline.dueAt) >= now + 7 * day,
  );
  const done = deadlines.data?.filter((deadline) => deadline.completedAt) ?? [];
  const reminders = dueSoon.filter(
    (deadline) =>
      deadline.reminderRaisedAt && Date.parse(deadline.dueAt) <= now + day,
  );
  const editing = editor?.deadline;

  async function change(action: (token: string) => Promise<unknown>) {
    setSaving(true);
    setError('');
    try {
      await withToken(action);
      await deadlines.reload();
    } finally {
      setSaving(false);
    }
  }

  async function retry() {
    setRetrying(true);
    try {
      await deadlines.reload();
    } finally {
      setRetrying(false);
    }
  }

  const sectionProps = {
    now,
    busy: saving,
    onEdit: (deadline: Deadline) => setEditor({ deadline }),
    onToggle: (deadline: Deadline) => {
      void change((token) =>
        api.setCompletion(deadline.id, !deadline.completedAt, token),
      ).catch((failure: Error) => setError(failure.message));
    },
  };

  return (
    <>
      <div className="deadline-page-heading">
        <h1>Deadlines</h1>
        {deadlines.data && (
          <button
            className="button"
            type="button"
            onClick={() => setEditor({ deadline: null })}
            disabled={saving}
          >
            Add deadline
          </button>
        )}
      </div>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {deadlines.error && (
        <div className="notice notice-error deadline-load-error">
          <span role="alert">{deadlines.error.message}</span>
          <button
            type="button"
            className="button button-outline"
            onClick={() => void retry()}
            disabled={retrying}
          >
            {retrying ? 'Retrying…' : 'Try again'}
          </button>
        </div>
      )}
      {deadlines.loading && (
        <p className="muted" role="status">
          Loading deadlines…
        </p>
      )}
      {deadlines.data && (
        <>
          <div aria-live="polite">
            {reminders.length > 0 && (
              <ul
                className="deadline-reminders"
                aria-label="Deadline reminders"
              >
                {reminders.map((deadline) => (
                  <li className="notice deadline-reminder" key={deadline.id}>
                    <BellRing size={17} aria-hidden />
                    <span>
                      <strong>{deadline.title}</strong> is due within 24 hours
                      at {dateTime.format(new Date(deadline.dueAt))}.
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="deadline-grid">
            <div className="card">
              {overdue.length > 0 && (
                <DeadlineSection
                  title="Overdue"
                  items={overdue}
                  {...sectionProps}
                />
              )}
              <DeadlineSection
                title="Due soon"
                items={dueSoon}
                empty="No deadlines due in the next 7 days."
                {...sectionProps}
              />
              {later.length > 0 && (
                <DeadlineSection
                  title="Later"
                  items={later}
                  {...sectionProps}
                />
              )}
            </div>
            <div className="card">
              <DeadlineSection
                title="Done"
                items={done}
                empty="No completed deadlines."
                {...sectionProps}
              />
            </div>
          </div>
        </>
      )}
      {editor && (
        <DeadlineEditor
          deadline={editor.deadline}
          busy={saving}
          onClose={() => setEditor(null)}
          onSave={(input) =>
            change((token) =>
              editing
                ? api.update(editing.id, input, token)
                : api.create(input, token),
            )
          }
          onDelete={
            editing
              ? () => change((token) => api.remove(editing.id, token))
              : undefined
          }
        />
      )}
    </>
  );
}
