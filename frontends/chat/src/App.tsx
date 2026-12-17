import { signInUrl, useSession } from '@campus-os/web-session';
import { LockKeyhole } from 'lucide-react';
import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { Chat } from './Chat';
import { ManageRooms } from './ManageRooms';
import { AdminSubgroupRequests } from './SubgroupRequests';
import { Shell } from './components/Shell';
import { leave } from './leave';

export const BASENAME = '/chat';

function SignedInOnly() {
  const { session, expired } = useSession();
  const { pathname, search } = useLocation();
  const signIn = signInUrl(`${BASENAME}${pathname}${search}`);

  useEffect(() => {
    if (!session && !expired) leave.to(signIn);
  }, [session, expired, signIn]);

  if (session) return <Shell user={session.user} />;
  if (!expired) return null;

  return (
    <main className="chat-session card">
      <h1>
        <LockKeyhole size={22} aria-hidden /> Session expired
      </h1>
      <p>Sign in again to continue.</p>
      <a className="button" href={signIn}>
        Sign in
      </a>
    </main>
  );
}

function StudentChat() {
  const { session } = useSession();
  if (!session) return null;
  if (
    session.user.roles.includes('admin') &&
    !session.user.roles.includes('student')
  ) {
    return (
      <>
        <h1>Chat</h1>
        <p className="notice">Course rooms are available to students.</p>
      </>
    );
  }
  return <Chat key={session.user.id} session={session} />;
}

function ChatHome() {
  const { session } = useSession();
  const adminOnly =
    session?.user.roles.includes('admin') &&
    !session.user.roles.includes('student');
  return <Navigate to={adminOnly ? '/manage' : '/rooms'} replace />;
}

function AdminChat({ requests = false }: { requests?: boolean }) {
  const { session } = useSession();
  return session?.user.roles.includes('admin') ? (
    requests ? (
      <AdminSubgroupRequests key={session.user.id} />
    ) : (
      <ManageRooms key={session.user.id} session={session} />
    )
  ) : (
    <Navigate to="/rooms" replace />
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<SignedInOnly />}>
        <Route index element={<ChatHome />} />
        <Route path="rooms/:roomId?" element={<StudentChat />} />
        <Route path="manage/:roomId?" element={<AdminChat />} />
        <Route path="subgroup-requests" element={<AdminChat requests />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
