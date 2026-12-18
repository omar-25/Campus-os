import { ROLES, useSession, type User } from '@campus-os/web-session';
import {
  CircleHelp,
  ClipboardList,
  LogOut,
  MessageSquare,
  MessagesSquare,
  Shield,
  ShoppingBag,
  Store,
  UserRound,
  UsersRound,
  UtensilsCrossed,
} from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router';
import { useCart } from '../cart';
import { canManage, canOrder, isAdmin } from '../roles';
import { Brand } from './Brand';

export function Shell({ user }: { user: User }) {
  const { signOut } = useSession();
  const { count } = useCart();
  const isStudent = user.roles.includes('student');
  const admin = isAdmin(user);
  return (
    <div className="shell">
      <aside className="sidebar">
        <Brand />
        {/*
          Same top-level items as the auth frontend's sidebar, so the menu
          doesn't change when you move between frontends. Its pages are
          another app: plain <a> links (a page load). Food's own pages are
          its sub-items.
        */}
        <nav aria-label="Main">
          <a href="/">
            <UserRound size={18} aria-hidden /> Your account
          </a>
          <Link to="/" className="active">
            <UtensilsCrossed size={18} aria-hidden /> Food
          </Link>
          <div className="nav-children" role="group" aria-label="Food">
            {canOrder(user) && (
              <>
                <NavLink to="/shops">
                  <Store size={16} aria-hidden /> Order food
                </NavLink>
                <NavLink to="/checkout">
                  <ShoppingBag size={16} aria-hidden /> Cart
                  {count > 0 && (
                    <span className="nav-count" aria-label={`${count} items`}>
                      {count}
                    </span>
                  )}
                </NavLink>
                <NavLink to="/orders">
                  <ClipboardList size={16} aria-hidden /> My orders
                </NavLink>
              </>
            )}
            {canManage(user) && (
              <NavLink to="/manage">
                <Store size={16} aria-hidden /> Manage shops
              </NavLink>
            )}
          </div>
          {(isStudent || admin) && (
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
                {admin && (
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
