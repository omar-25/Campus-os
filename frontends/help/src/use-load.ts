import { useSession } from '@campus-os/web-session';
import { useCallback, useEffect, useRef, useState } from 'react';

export function useLoad<T>(load: (token: string) => Promise<T>) {
  const { withToken } = useSession();
  const [state, setState] = useState<{
    loading: boolean;
    data?: T;
    error?: unknown;
  }>({ loading: true });
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const call = ++latest.current;
    setState({ loading: true });
    try {
      const data = await withToken(load);
      if (call === latest.current) setState({ loading: false, data });
    } catch (error) {
      if (call === latest.current) setState({ loading: false, error });
    }
  }, [load, withToken]);

  useEffect(() => {
    void reload();
    return () => {
      latest.current += 1;
    };
  }, [reload]);

  return { ...state, reload };
}
