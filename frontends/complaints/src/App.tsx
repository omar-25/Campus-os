import { signInUrl, useSession } from '@campus-os/web-session';
import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { ComplaintsView } from './complaints-view';
import { Shell } from './components/Shell';
import { leave } from './leave';
import type { Role } from './types';

export const BASENAME = '/complaints';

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
  if (session?.user.roles.includes('student'))
    return <Navigate to="/mine" replace />;
  if (session?.user.roles.includes('admin'))
    return <Navigate to="/admin" replace />;
  return (
    <p className="notice">Complaints is available to students and admins.</p>
  );
}

function RolePage({ role }: { role: Role }) {
  const { session } = useSession();
  return session?.user.roles.includes(role) ? (
    <ComplaintsView role={role} />
  ) : (
    <Navigate to="/" replace />
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<SignedInOnly />}>
        <Route index element={<Home />} />
        <Route
          path="mine"
          element={<RolePage key="student" role="student" />}
        />
        <Route path="admin" element={<RolePage key="admin" role="admin" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
