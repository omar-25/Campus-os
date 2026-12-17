import { useEffect, useReducer, useState } from 'react';

export function useCountdown(until: number | null): number {
  const [, tick] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    if (!until || until <= Date.now()) return;
    const timer = setInterval(() => {
      tick();
      if (Date.now() >= until) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [until]);

  return until ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0;
}

export function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function useRetryWait() {
  const [until, setUntil] = useState<number | null>(null);
  const left = useCountdown(until);
  return {
    left,
    waiting: until !== null && left > 0,
    active: until !== null,
    wait: (seconds?: number) =>
      setUntil(seconds ? Date.now() + seconds * 1000 : null),
  };
}
