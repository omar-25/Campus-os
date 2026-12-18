import { useSession } from '@campus-os/web-session';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { api } from './api';
import { ComplaintHistory, shortDate, StatusBadge } from './complaint-details';
import { categories } from './types';
import type { Category, Complaint } from './types';

export function StudentComplaints({
  complaints,
  reload,
}: {
  complaints: Complaint[];
  reload: () => Promise<void>;
}) {
  const { withToken } = useSession();
  const [category, setCategory] = useState<Category | ''>('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);

  const selected =
    complaints.find((item) => item.id === selectedId) ?? complaints[0];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!category) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setSaving(true);
    setFeedback(null);

    try {
      const created = await withToken((token) =>
        api.submit(token, {
          category,
          subject: String(data.get('subject') ?? ''),
          description: String(data.get('description') ?? ''),
          anonymous: data.has('anonymous'),
          ...(category === 'courses'
            ? { courseCode: String(data.get('courseCode') ?? '') }
            : {}),
        }),
      );
      form.reset();
      setCategory('');
      setSelectedId(created.id);
      setFeedback({ text: 'Complaint submitted.' });
      await reload();
    } catch (error) {
      setFeedback({
        text:
          error instanceof Error
            ? error.message
            : 'Could not submit the complaint.',
        error: true,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="complaint-grid student-grid">
      <section className="card" aria-labelledby="new-complaint">
        <h2 id="new-complaint">New complaint</h2>
        <form className="complaint-form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="complaint-category">Category</label>
            <select
              id="complaint-category"
              name="category"
              required
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as Category | '')
              }
            >
              <option disabled value="">
                Select category
              </option>
              {Object.entries(categories).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          {category === 'courses' && (
            <label>
              Course code
              <input
                required
                name="courseCode"
                maxLength={32}
                placeholder="e.g. CS425"
              />
            </label>
          )}
          <label>
            Subject
            <input
              required
              name="subject"
              maxLength={120}
              placeholder="Short summary"
            />
          </label>
          <label>
            Description
            <textarea
              required
              name="description"
              maxLength={5000}
              rows={4}
              placeholder="What happened, where, and when?"
            />
          </label>
          <label className="anonymous-field">
            <input
              name="anonymous"
              role="switch"
              type="checkbox"
              aria-label="Anonymous"
            />
            <span>
              Anonymous<small>Hide your identity from admins.</small>
            </span>
          </label>
          {feedback && (
            <p
              role={feedback.error ? 'alert' : 'status'}
              className={feedback.error ? 'notice notice-error' : 'notice'}
            >
              {feedback.text}
            </p>
          )}
          <button
            type="submit"
            className="button button-wide"
            disabled={saving}
          >
            {saving ? 'Submitting…' : 'Submit complaint'}
          </button>
        </form>
      </section>

      <div className="stack">
        <section className="card" aria-labelledby="your-complaints">
          <h2 id="your-complaints">Your complaints</h2>
          {complaints.length === 0 ? (
            <p className="muted empty">
              You haven’t submitted a complaint yet.
            </p>
          ) : (
            <ul className="complaint-list">
              {complaints.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="complaint-choice"
                    aria-pressed={item.id === selected?.id}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <span>
                      <strong>{item.subject}</strong>
                      <small>
                        {categories[item.category]}, sent{' '}
                        {shortDate(item.createdAt)}
                      </small>
                    </span>
                    <StatusBadge status={item.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {selected && (
          <section className="card" aria-labelledby="student-detail">
            <div className="detail-heading">
              <h2 id="student-detail">{selected.subject}</h2>
              <StatusBadge status={selected.status} />
            </div>
            <p className="detail-meta">
              {categories[selected.category]}
              {selected.courseCode && ' · ' + selected.courseCode}
              {selected.anonymous && ' · Anonymous'}
            </p>
            <p className="description">{selected.description}</p>
            <ComplaintHistory complaint={selected} />
          </section>
        )}
      </div>
    </div>
  );
}
