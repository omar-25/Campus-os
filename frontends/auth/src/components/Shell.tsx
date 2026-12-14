import { LogOut, UserRound, UsersRound } from 'lucide-react';
import { NavLink, Outlet } from 'react-router';
import { ROLES, type User } from '../api';
import { useSession } from '../session';
import { Brand } from './Brand';

export function Shell({ user }: { user: User }) {
  const { signOut } = useSession();
  return (
    <div className="shell">
      <aside className="sidebar">
        <Brand />
        <nav aria-label="Main">
          <NavLink to="/" end>
            <UserRound size={18} aria-hidden /> Your account
          </NavLink>
          {user.roles.includes('admin') && (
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
