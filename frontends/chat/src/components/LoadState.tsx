import { CircleAlert } from 'lucide-react';

export function Loading({ label }: { label: string }) {
  return (
    <div className="chat-skeleton" role="status" aria-label={label}>
      <div aria-hidden />
      <div aria-hidden />
      <div aria-hidden />
    </div>
  );
}

export function LoadError({
  message,
  retry,
}: {
  message: string;
  retry: () => void;
}) {
  return (
    <div className="chat-load-error">
      <p role="alert">
        <CircleAlert size={17} aria-hidden /> {message}
      </p>
      <button
        type="button"
        className="button button-outline chat-small-button"
        onClick={retry}
      >
        Try again
      </button>
    </div>
  );
}
