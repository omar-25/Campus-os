'use client';

import { BellRing, CircleAlert, Pencil } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { DeadlineEditor } from './deadline-editor';
import type { Deadline, DeadlineStatus } from './types';

const day = 24 * 60 * 60 * 1000;
const exactTime = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Africa/Cairo',
});

function deadlineTiming(deadline: Deadline, now: number) {
  const remaining = Date.parse(deadline.dueAt) - now;
  if (deadline.completedAt) return { text: 'Done', tone: 'green' };
  if (remaining <= 0) return { text: 'Overdue', tone: 'red' };
  if (remaining <= day) return { text: 'Due within 24h', tone: 'red' };
  if (remaining < 7 * day) return { text: 'In ' + Math.ceil(remaining / day) + ' days', tone: 'yellow' };
  return { text: 'In ' + Math.ceil(remaining / day) + ' days', tone: 'blue' };
}

async function saveChange(path: string, method: string, data?: object) {
  let response: Response;
  try {
    response = await fetch('/api/deadlines' + path, {
      method,
      headers: data ? { 'Content-Type': 'application/json' } : undefined,
      body: data ? JSON.stringify(data) : undefined,
    });
  } catch {
    throw new Error('The deadline service could not be reached. Try again.');
  }

  if (!response.ok) {
    const result = await response.json().catch(() => null) as { message?: string | string[] } | null;
    const message = Array.isArray(result?.message) ? result.message[0] : result?.message;
    throw new Error(message || 'The deadline could not be updated. Try again.');
  }
}

type SectionProps = {
  title: string;
  items: Deadline[];
  now: number;
  busy: boolean;
  empty?: string;
  onEdit: (deadline: Deadline) => void;
  onToggle: (deadline: Deadline) => void;
};

function DeadlineSection({ title, items, now, busy, empty, onEdit, onToggle }: SectionProps) {
  return (
    <section className="deadline-section">
      <h2>{title}</h2>
      {items.length > 0 ? (
        <ul className="deadline-list">
          {items.map((deadline) => {
            const timing = deadlineTiming(deadline, now);
            return (
              <li className="deadline-row" key={deadline.id}>
                <input
                  type="checkbox"
                  aria-label={deadline.completedAt ? 'Mark ' + deadline.title + ' unfinished' : 'Mark ' + deadline.title + ' done'}
                  checked={Boolean(deadline.completedAt)}
                  disabled={busy}
                  onChange={() => onToggle(deadline)}
                />
                <button type="button" className="deadline-name" onClick={() => onEdit(deadline)} disabled={busy}>
                  <span className="sr-only">Edit </span>
                  <span className="deadline-title">{deadline.title}<Pencil size={12} aria-hidden="true" /></span>
                  <span className="deadline-course">{deadline.course}</span>
                </button>
                <span className={'badge ' + timing.tone}>
                  <time dateTime={deadline.dueAt} title={exactTime.format(new Date(deadline.dueAt)) + ' (Cairo)'}>
                    {timing.text}
                  </time>
                </span>
              </li>
            );
          })}
        </ul>
      ) : <p className="empty-copy">{empty}</p>}
    </section>
  );
}

export function DeadlineBoard({ deadlines, status, now }: {
  deadlines: Deadline[];
  status: DeadlineStatus;
  now: number;
}) {
  const router = useRouter();
  const [editor, setEditor] = useState<{ deadline: Deadline | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [refreshing, startTransition] = useTransition();

  useEffect(() => {
    if (status !== 'ready') return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [router, status]);

  const busy = saving || refreshing;
  const open = deadlines.filter((deadline) => !deadline.completedAt);
  const overdue = open.filter((deadline) => Date.parse(deadline.dueAt) <= now);
  const dueSoon = open.filter((deadline) => Date.parse(deadline.dueAt) > now && Date.parse(deadline.dueAt) < now + 7 * day);
  const later = open.filter((deadline) => Date.parse(deadline.dueAt) >= now + 7 * day);
  const done = deadlines.filter((deadline) => deadline.completedAt);
  const reminders = open.filter((deadline) =>
    deadline.reminderRaisedAt && Date.parse(deadline.dueAt) > now && Date.parse(deadline.dueAt) <= now + day,
  );

  async function change(path: string, method: string, data?: object) {
    setSaving(true);
    setError('');
    try {
      await saveChange(path, method, data);
      startTransition(() => router.refresh());
    } finally {
      setSaving(false);
    }
  }

  const sectionProps = {
    now,
    busy,
    onEdit: (deadline: Deadline) => setEditor({ deadline }),
    onToggle: (deadline: Deadline) => {
      void change('/' + deadline.id + '/completion', 'PATCH', { completed: !deadline.completedAt })
        .catch((failure: Error) => setError(failure.message));
    },
  };

  return (
    <>
      <header className="page-top">
        <h1>Deadlines</h1>
        {status === 'ready' && (
          <button className="primary" type="button" onClick={() => setEditor({ deadline: null })} disabled={busy}>
            Add deadline
          </button>
        )}
      </header>

      {status === 'ready' ? (
        <>
          {error && <p className="notice error" role="alert"><CircleAlert size={17} aria-hidden="true" />{error}</p>}
          <div aria-live="polite">
            {reminders.length > 0 && (
              <ul className="reminders" aria-label="Deadline reminders">
                {reminders.map((deadline) => (
                  <li className="notice reminder" key={deadline.id}>
                    <BellRing size={17} aria-hidden="true" />
                    <span><strong>{deadline.title}</strong> is due within 24 hours at {exactTime.format(new Date(deadline.dueAt))} Cairo time.</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="deadline-grid">
            <div className="panel">
              {overdue.length > 0 && <DeadlineSection title="Overdue" items={overdue} {...sectionProps} />}
              <DeadlineSection title="Due soon" items={dueSoon} empty="No deadlines due in the next 7 days." {...sectionProps} />
              {later.length > 0 && <DeadlineSection title="Later" items={later} {...sectionProps} />}
            </div>
            <div className="panel">
              <DeadlineSection title="Done" items={done} empty="No completed deadlines." {...sectionProps} />
            </div>
          </div>
        </>
      ) : (
        <section className="panel status-panel" aria-label="Deadline service status">
          <h2>{status === 'signed-out' ? 'Sign in to continue' : status === 'forbidden' ? 'Student access required' : 'Deadlines could not load'}</h2>
          {status === 'forbidden' && <p className="empty-copy">Use your Campus OS student account to view deadlines.</p>}
          {status === 'signed-out' && <p className="empty-copy">Open Deadlines from your signed-in Campus OS session.</p>}
          {status === 'unavailable' && (
            <button className="secondary" type="button" disabled={refreshing} onClick={() => startTransition(() => router.refresh())}>
              {refreshing ? 'Retrying…' : 'Try again'}
            </button>
          )}
        </section>
      )}

      {editor && (
        <DeadlineEditor
          deadline={editor.deadline}
          busy={busy}
          onClose={() => setEditor(null)}
          onSave={(input) => editor.deadline
            ? change('/' + editor.deadline.id, 'PUT', input)
            : change('', 'POST', input)}
          onDelete={editor.deadline ? () => change('/' + editor.deadline?.id, 'DELETE') : undefined}
        />
      )}
    </>
  );
}
