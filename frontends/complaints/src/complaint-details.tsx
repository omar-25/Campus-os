import { statuses } from './types';
import type { Complaint, Status } from './types';

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Africa/Cairo',
});
const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Africa/Cairo',
});

export function shortDate(value: string) {
  return dateFormatter.format(new Date(value));
}

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={'chip complaint-status status-' + status}>
      {statuses[status]}
    </span>
  );
}

export function ComplaintHistory({ complaint }: { complaint: Complaint }) {
  return (
    <ol className="timeline" aria-label="Complaint activity">
      <li>
        <strong>Submitted</strong>
        <time dateTime={complaint.createdAt}>
          {timeFormatter.format(new Date(complaint.createdAt))}
        </time>
      </li>
      {complaint.replies.map((reply) => (
        <li key={reply.id}>
          <strong>Reply from admin</strong>
          <time dateTime={reply.createdAt}>
            {timeFormatter.format(new Date(reply.createdAt))}
          </time>
          <p className="reply">{reply.message}</p>
        </li>
      ))}
    </ol>
  );
}
