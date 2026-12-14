import type { ReactNode } from 'react';
import { Clock, GraduationCap } from 'lucide-react';
import Link from 'next/link';

export default function DeadlineLayout({ children }: { children: ReactNode }) {
  return (
    <div className="campus-shell">
      <a className="skip-link" href="#main">Skip to deadlines</a>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-icon"><GraduationCap size={19} aria-hidden="true" /></span>
          <span>Campus OS</span>
        </div>
        <nav className="campus-nav" aria-label="Campus services">
          <Link href="/deadlines" className="nav-item" aria-current="page">
            <Clock size={16} aria-hidden="true" />
            <span>Deadlines</span>
          </Link>
        </nav>
        <div className="profile">
          <span className="profile-icon" aria-hidden="true">S</span>
          <span>Student</span>
        </div>
      </aside>
      <main className="workspace" id="main">{children}</main>
    </div>
  );
}
