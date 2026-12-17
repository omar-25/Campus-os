import { useSession } from '@campus-os/web-session';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiError } from './api';

interface Loaded<T> {
  data: T | undefined;
  error: ApiError | null;
  loading: boolean;
  /** Loads again in the background, keeping the current data on screen. */
  reload: () => Promise<void>;
}

/**
 * Loads data with the session token. A 401 ends the session (and so sends
 * the user to sign in). With `everyMs`, reloads on that interval while the
 * page is visible.
 */
export function useLoad<T>(
  load: (token: string) => Promise<T>,
  deps: unknown[],
  everyMs?: number,
): Loaded<T> {
  const { withToken } = useSession();
  const [data, setData] = useState<T>();
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(() => withToken(load), deps);

  const reload = useCallback(async () => {
    const call = ++latest.current;
    try {
      const result = await run();
      if (call !== latest.current) return;
      setData(result);
      setError(null);
    } catch (err) {
      if (call === latest.current) setError(err as ApiError);
    } finally {
      if (call === latest.current) setLoading(false);
    }
  }, [run]);

  useEffect(() => {
    setLoading(true);
    setData(undefined);
    void reload();
    return () => {
      latest.current += 1; // ignore answers that arrive after leaving
    };
  }, [reload]);

  useEffect(() => {
    if (!everyMs) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void reload();
    }, everyMs);
    return () => clearInterval(timer);
  }, [reload, everyMs]);

  return { data, error, loading, reload };
}
