import type { User } from '@campus-os/web-session';
import { AlertCircle } from 'lucide-react';
import { errorMessage, categories, type Category } from './api';

export function CategoryChip({ category }: { category: Category }) {
  return (
    <span
      className={`help-chip${category === 'LOST_AND_FOUND' ? ' lost' : ''}`}
    >
      {categories[category]}
    </span>
  );
}

const dateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function Byline({
  authorId,
  createdAt,
  user,
}: {
  authorId: string;
  createdAt: string;
  user: User;
}) {
  const date = new Date(createdAt);
  return (
    <p className="help-meta">
      <span title={authorId === user.id ? undefined : authorId}>
        {authorId === user.id
          ? user.name
          : `Campus member · ${authorId.slice(-6)}`}
      </span>
      {' · '}
      <time dateTime={createdAt}>
        {Number.isNaN(date.getTime())
          ? 'Date unavailable'
          : dateFormat.format(date)}
      </time>
    </p>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <div className="card help-skeleton" role="status" aria-label={label}>
      <span />
      <span />
      <span />
    </div>
  );
}

export function LoadError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <div className="card help-load-error">
      <p role="alert">
        <AlertCircle size={18} aria-hidden /> {errorMessage(error)}
      </p>
      <button className="button button-outline" type="button" onClick={retry}>
        Try again
      </button>
    </div>
  );
}
