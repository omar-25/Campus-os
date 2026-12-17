import { clock, type useRetryWait } from '../countdown';

interface ErrorNoticeProps {
  message: string;
  retry: ReturnType<typeof useRetryWait>;
}

export function ErrorNotice({ message, retry }: ErrorNoticeProps) {
  if (!message || (retry.active && !retry.waiting)) return null;
  return (
    <p className="notice notice-error" role="alert">
      {message}
      {retry.waiting && (
        <>
          {' '}
          Try again in <span className="countdown">{clock(retry.left)}</span>.
        </>
      )}
    </p>
  );
}
