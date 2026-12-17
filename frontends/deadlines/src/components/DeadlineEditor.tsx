import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { Deadline, DeadlineInput } from '../api';
import { Field } from './Field';

function localDateTime(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

interface EditorProps {
  deadline: Deadline | null;
  busy: boolean;
  onClose: () => void;
  onSave: (input: DeadlineInput) => Promise<void>;
  onDelete?: () => Promise<void>;
}

export function DeadlineEditor({
  deadline,
  busy,
  onClose,
  onSave,
  onDelete,
}: EditorProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const kindId = useId();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [earliest] = useState(() =>
    localDateTime(new Date(Math.ceil(Date.now() / 60_000) * 60_000)),
  );

  useEffect(() => {
    const panel = dialog.current;
    panel?.showModal();
    return () => panel?.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const form = new FormData(event.currentTarget);
    const title = String(form.get('title')).trim();
    const course = String(form.get('course')).trim();
    const dueAt = new Date(String(form.get('dueAt')));
    if (!title || !course) {
      setError('Enter a deadline title and course.');
      return;
    }
    if (!Number.isFinite(dueAt.getTime()) || dueAt.getTime() <= Date.now()) {
      setError('Choose a due date and time in the future.');
      return;
    }

    try {
      await onSave({
        title,
        course,
        kind: form.get('kind') === 'exam' ? 'exam' : 'assignment',
        dueAt: dueAt.toISOString(),
      });
      onClose();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'The deadline could not be saved.',
      );
    }
  }

  async function confirmDeletion() {
    if (!onDelete) return;
    setError('');
    try {
      await onDelete();
      onClose();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'The deadline could not be deleted.',
      );
    }
  }

  return (
    <dialog
      ref={dialog}
      className="card deadline-dialog"
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header className="deadline-dialog-heading">
        <h2 id={headingId}>
          {deleting
            ? 'Delete deadline?'
            : deadline
              ? 'Edit deadline'
              : 'Add deadline'}
        </h2>
        <button
          className="icon-button"
          type="button"
          aria-label="Close dialog"
          onClick={onClose}
          disabled={busy}
        >
          <X size={19} aria-hidden />
        </button>
      </header>
      {deleting ? (
        <>
          <p>
            Remove <strong>{deadline?.title}</strong> from your deadlines?
          </p>
          {error && (
            <p className="notice notice-error" role="alert">
              {error}
            </p>
          )}
          <div className="deadline-dialog-actions">
            <button
              className="button button-outline"
              type="button"
              disabled={busy}
              onClick={() => {
                setDeleting(false);
                setError('');
              }}
            >
              Cancel
            </button>
            <button
              className="button deadline-danger"
              type="button"
              disabled={busy}
              onClick={() => void confirmDeletion()}
            >
              {busy ? 'Deleting…' : 'Delete deadline'}
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={submit}>
          <Field
            label="Title"
            name="title"
            autoFocus
            required
            maxLength={120}
            defaultValue={deadline?.title}
          />
          <Field
            label="Course"
            name="course"
            required
            maxLength={120}
            defaultValue={deadline?.course}
          />
          <div className="field">
            <label htmlFor={kindId}>Type</label>
            <select
              id={kindId}
              name="kind"
              defaultValue={deadline?.kind ?? 'assignment'}
            >
              <option value="assignment">Assignment</option>
              <option value="exam">Exam</option>
            </select>
          </div>
          <Field
            label="Due date and time"
            name="dueAt"
            type="datetime-local"
            min={earliest}
            required
            defaultValue={
              deadline ? localDateTime(new Date(deadline.dueAt)) : undefined
            }
            hint="Enter the date and time in your local time zone."
          />
          {error && (
            <p className="notice notice-error" role="alert">
              {error}
            </p>
          )}
          <div className="deadline-dialog-actions">
            {onDelete && (
              <button
                className="text-button deadline-delete"
                type="button"
                disabled={busy}
                onClick={() => {
                  setDeleting(true);
                  setError('');
                }}
              >
                Delete
              </button>
            )}
            <button
              className="button button-outline"
              type="button"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>
            <button className="button" type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Save deadline'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
