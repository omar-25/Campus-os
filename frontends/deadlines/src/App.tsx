import { signInUrl, useSession } from '@campus-os/web-session';
import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { Shell } from './components/Shell';
import { leave } from './leave';
import { DeadlineBoard } from './pages/DeadlineBoard';

export const BASENAME = '/deadlines';

function SignedInOnly() {
  const { session } = useSession();
  const { pathname, search } = useLocation();

  useEffect(() => {
    if (!session) leave.to(signInUrl(BASENAME + pathname + search));
  }, [session, pathname, search]);

  return session ? <Shell key={session.user.id} user={session.user} /> : null;
}

function Home() {
  const { session } = useSession();
  if (session?.user.roles.includes('student')) return <DeadlineBoard />;

  return (
    <>
      <h1>Deadlines</h1>
      <p className="notice">Deadline tracking is available to students.</p>
    </>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<SignedInOnly />}>
        <Route index element={<Home />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
