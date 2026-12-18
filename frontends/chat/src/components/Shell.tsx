import { ROLES, useSession, type User } from '@campus-os/web-session';
import {
  CircleHelp,
  MessagesSquare,
  ClipboardList,
  LogOut,
  MessageSquare,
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
  const isStudent = user.roles.includes('student');
  const isAdmin = user.roles.includes('admin');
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
          {(isStudent || isAdmin) && (
            <>
              <Link to={isStudent ? '/rooms' : '/manage'} className="active">
                <MessageSquare size={18} aria-hidden /> Chat
              </Link>
              <div className="nav-children" role="group" aria-label="Chat">
                {isStudent && (
                  <NavLink to="/rooms">
                    <MessagesSquare size={16} aria-hidden /> Course Rooms
                  </NavLink>
                )}
                {isAdmin && (
                  <>
                    <NavLink to="/manage">
                      <Shield size={16} aria-hidden /> Manage Rooms
                    </NavLink>
                    <NavLink to="/subgroup-requests">
                      <ClipboardList size={16} aria-hidden /> Subgroup Requests
                    </NavLink>
                  </>
                )}
              </div>
            </>
          )}
          <a href="/help/">
            <CircleHelp size={18} aria-hidden /> Help Hub
          </a>
          {isAdmin && (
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
