import { useSession } from '@campus-os/web-session';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from './api';

export function useLoad<T>(
  load: (token: string) => Promise<T>,
  refreshKey?: number,
) {
  const { withToken } = useSession();
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const call = ++latest.current;
    setLoading(true);
    setError(null);
    try {
      const result = await withToken(load);
      if (call === latest.current) setData(result);
    } catch (error) {
      if (call === latest.current) setError(errorMessage(error));
    } finally {
      if (call === latest.current) setLoading(false);
    }
  }, [load, withToken]);

  useEffect(() => {
    void reload();
    return () => {
      latest.current += 1;
    };
  }, [reload, refreshKey]);

  return { data, setData, error, loading, reload };
}
