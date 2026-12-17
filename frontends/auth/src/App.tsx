import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { Shell } from './components/Shell';
import { Account } from './pages/Account';
import { Accounts } from './pages/Accounts';
import { ForgotPassword } from './pages/ForgotPassword';
import { SignIn } from './pages/SignIn';
import { SignUp } from './pages/SignUp';
import { useSession } from './session';

function SignedOutOnly() {
  const { session } = useSession();
  const { state } = useLocation();
  return session ? <Navigate to={state?.from ?? '/'} replace /> : <Outlet />;
}

function SignedInOnly() {
  const { session } = useSession();
  const { pathname } = useLocation();
  if (!session) {
    return <Navigate to="/signin" state={{ from: pathname }} replace />;
  }
  return <Shell user={session.user} />;
}

/** Hides the page only. The auth service checks the role on every request. */
function AdminOnly() {
  const { session } = useSession();
  return session?.user.roles.includes('admin') ? (
    <Outlet />
  ) : (
    <Navigate to="/" replace />
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<SignedOutOnly />}>
        <Route path="/signin" element={<SignIn />} />
        <Route path="/signup" element={<SignUp />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
      </Route>
      <Route element={<SignedInOnly />}>
        <Route index element={<Account />} />
        <Route element={<AdminOnly />}>
          <Route path="/accounts" element={<Accounts />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
