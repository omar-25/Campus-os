import {
  CircleHelp,
  LogOut,
  MessageSquare,
  MessagesSquare,
  Shield,
  UserRound,
  UsersRound,
  UtensilsCrossed,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router';
import { ROLES, type User } from '../api';
import { useSession } from '@campus-os/web-session';
import { Brand } from './Brand';

/** Roles the food ordering frontend has pages for. */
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
          <NavLink to="/" end>
            <UserRound size={18} aria-hidden /> Your account
          </NavLink>
          {user.roles.some((role) => FOOD_ROLES.includes(role)) && (
            // A separate frontend at /food/, so a page load, not a NavLink.
            <a href="/food/">
              <UtensilsCrossed size={18} aria-hidden /> Food
            </a>
          )}
          {(isStudent || isAdmin) && (
            <>
              <a href={isStudent ? '/chat/' : '/chat/manage'}>
                <MessageSquare size={18} aria-hidden /> Chat
              </a>
              <div className="nav-children" role="group" aria-label="Chat">
                {isStudent && (
                  <a href="/chat/rooms">
                    <MessagesSquare size={16} aria-hidden /> Course Rooms
                  </a>
                )}
                {isAdmin && (
                  <a href="/chat/manage">
                    <Shield size={16} aria-hidden /> Manage Rooms
                  </a>
                )}
              </div>
            </>
          )}
          <a href="/help/">
            <CircleHelp size={18} aria-hidden /> Help Hub
          </a>
          {isAdmin && (
            <NavLink to="/accounts">
              <UsersRound size={18} aria-hidden /> Accounts
            </NavLink>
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
