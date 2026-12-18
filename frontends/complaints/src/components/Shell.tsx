import { ROLES, useSession, type User } from '@campus-os/web-session';
import {
  CalendarDays,
  ClipboardList,
  LogOut,
  MessageSquareWarning,
  Shield,
  UserRound,
  UsersRound,
  UtensilsCrossed,
} from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router';
import { Brand } from './Brand';

const FOOD_ROLES = ['student', 'restaurant_staff', 'admin'];

export function Shell({ user }: { user: User }) {
  const { signOut } = useSession();
  const student = user.roles.includes('student');
  const admin = user.roles.includes('admin');

  return (
    <div className="shell">
      <aside className="sidebar">
        <Brand />
        <nav aria-label="Main">
          <a href="/">
            <UserRound size={18} aria-hidden /> Your account
          </a>
          {user.roles.some((role) => FOOD_ROLES.includes(role)) && (
            <a href="/food/">
              <UtensilsCrossed size={18} aria-hidden /> Food
            </a>
          )}
          {student && (
            <a href="/deadlines/">
              <CalendarDays size={18} aria-hidden /> Deadlines
            </a>
          )}
          {(student || admin) && (
            <>
              <Link to="/" className="active">
                <MessageSquareWarning size={18} aria-hidden /> Complaints
              </Link>
              <div
                className="nav-children"
                role="group"
                aria-label="Complaints"
              >
                {student && (
                  <NavLink to="/mine">
                    <ClipboardList size={16} aria-hidden /> My complaints
                  </NavLink>
                )}
                {admin && (
                  <NavLink to="/admin">
                    <Shield size={16} aria-hidden /> Complaint queue
                  </NavLink>
                )}
              </div>
            </>
          )}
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
