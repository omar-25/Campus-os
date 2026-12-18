import {
  ROLES,
  signInUrl,
  useSession,
  type User,
} from '@campus-os/web-session';
import {
  CircleHelp,
  ClipboardList,
  GraduationCap,
  List,
  LockKeyhole,
  LogOut,
  MessageSquare,
  MessagesSquare,
  Shield,
  UserRound,
  UsersRound,
  UtensilsCrossed,
} from 'lucide-react';
import { useEffect } from 'react';
import {
  Link,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
  useParams,
} from 'react-router';
import { Discussion } from './Discussion';
import { Feed } from './Feed';

export const BASENAME = '/help';
export const leave = { to: (url: string) => window.location.assign(url) };

function Shell({ user }: { user: User }) {
  const { signOut } = useSession();
  const student = user.roles.includes('student');
  const admin = user.roles.includes('admin');
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>
            <GraduationCap size={20} />
          </span>
          Campus OS
        </div>
        <nav aria-label="Main">
          <a href="/">
            <UserRound size={18} aria-hidden /> Your account
          </a>
          {(student || admin || user.roles.includes('restaurant_staff')) && (
            <a href="/food/">
              <UtensilsCrossed size={18} aria-hidden /> Food
            </a>
          )}
          {(student || admin) && (
            <>
              <a href={student ? '/chat/' : '/chat/manage'}>
                <MessageSquare size={18} aria-hidden /> Chat
              </a>
              <div className="nav-children" role="group" aria-label="Chat">
                {student && (
                  <a href="/chat/rooms">
                    <MessagesSquare size={16} aria-hidden /> Course Rooms
                  </a>
                )}
                {admin && (
                  <a href="/chat/manage">
                    <Shield size={16} aria-hidden /> Manage Rooms
                  </a>
                )}
                {admin && (
                  <a href="/chat/subgroup-requests">
                    <ClipboardList size={16} aria-hidden /> Subgroup Requests
                  </a>
                )}
              </div>
            </>
          )}
          <Link to="/" className="active">
            <CircleHelp size={18} aria-hidden /> Help Hub
          </Link>
          <div className="nav-children" role="group" aria-label="Help Hub">
            <NavLink to="/" end>
              <List size={16} aria-hidden /> Browse Posts
            </NavLink>
            {student && (
              <NavLink to="/my-posts">
                <ClipboardList size={16} aria-hidden /> My Posts
              </NavLink>
            )}
          </div>
          {admin && (
            <a href="/accounts">
              <UsersRound size={18} aria-hidden /> Accounts
            </a>
          )}
        </nav>
        <div className="user-card">
          <span className="avatar" aria-hidden>
            {user.name.charAt(0).toUpperCase()}
          </span>
          <div className="user-card-text">
            <strong>{user.name}</strong>
            <span>{user.roles.map((role) => ROLES[role]).join(', ')}</span>
          </div>
          <button
            className="icon-button"
            type="button"
            onClick={signOut}
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut size={18} aria-hidden />
          </button>
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}

function SignedInOnly() {
  const { session, expired } = useSession();
  const { pathname, search } = useLocation();
  const signIn = signInUrl(`${BASENAME}${pathname}${search}`);
  useEffect(() => {
    if (!session && !expired) leave.to(signIn);
  }, [session, expired, signIn]);
  if (session) return <Shell key={session.user.id} user={session.user} />;
  if (!expired) return null;
  return (
    <main className="help-session card">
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

function FeedRoute({ own = false }: { own?: boolean }) {
  const { session } = useSession();
  if (!session) return null;
  if (own && !session.user.roles.includes('student'))
    return <Navigate to="/" replace />;
  return <Feed key={own ? 'mine' : 'browse'} user={session.user} own={own} />;
}

function DiscussionRoute() {
  const { session } = useSession();
  const { postId } = useParams();
  if (!session || !postId) return null;
  return <Discussion key={postId} postId={postId} user={session.user} />;
}

export function App() {
  return (
    <Routes>
      <Route element={<SignedInOnly />}>
        <Route index element={<FeedRoute />} />
        <Route path="my-posts" element={<FeedRoute own />} />
        <Route path="posts/:postId" element={<DiscussionRoute />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
