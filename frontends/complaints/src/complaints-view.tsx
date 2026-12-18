import { useSession } from '@campus-os/web-session';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminComplaints } from './admin-complaints';
import { api } from './api';
import { StudentComplaints } from './student-complaints';
import type { AdminComplaint, Complaint, Role } from './types';

type Result =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'student'; complaints: Complaint[] }
  | { status: 'admin'; complaints: AdminComplaint[] };

export function ComplaintsView({ role }: { role: Role }) {
  const { withToken } = useSession();
  const [result, setResult] = useState<Result>({ status: 'loading' });
  const pending = useRef<AbortController | null>(null);

  const reload = useCallback(async () => {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    const { signal } = request;

    function showError(error: unknown) {
      if (signal.aborted) return;
      const message =
        error instanceof Error ? error.message : 'Complaints could not load.';
      setResult({ status: 'error', message });
    }

    async function watch(revision: string) {
      while (!signal.aborted && document.visibilityState === 'visible') {
        const update = await withToken((token) =>
          api.updates(token, signal, revision),
        );
        if (signal.aborted) return;
        if (update) {
          revision = update.revision;
          setResult({ status: 'student', complaints: update.complaints });
        }
      }
    }

    try {
      if (role === 'admin') {
        const complaints = await withToken((token) =>
          api.adminList(token, signal),
        );
        if (!signal.aborted) setResult({ status: 'admin', complaints });
        return;
      }

      const snapshot = await withToken((token) => api.updates(token, signal));
      if (signal.aborted) return;
      if (!snapshot) throw new Error('Complaints could not load.');
      setResult({ status: 'student', complaints: snapshot.complaints });
      void watch(snapshot.revision).catch(showError);
    } catch (error) {
      showError(error);
    }
  }, [role, withToken]);

  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === 'visible') void reload();
      else pending.current?.abort();
    }

    void reload();
    if (role === 'student')
      document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      pending.current?.abort();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [reload, role]);

  return (
    <>
      <h1>{role === 'student' ? 'Complaints' : 'Complaint queue'}</h1>
      {result.status === 'loading' && (
        <p role="status" className="notice">
          Loading complaints…
        </p>
      )}
      {result.status === 'error' && (
        <section className="card service-state">
          <p role="alert" className="notice notice-error">
            {result.message}
          </p>
          <button
            className="button button-outline"
            onClick={() => void reload()}
          >
            Try again
          </button>
        </section>
      )}
      {result.status === 'student' && (
        <StudentComplaints complaints={result.complaints} reload={reload} />
      )}
      {result.status === 'admin' && (
        <AdminComplaints complaints={result.complaints} reload={reload} />
      )}
    </>
  );
}
