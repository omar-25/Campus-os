import type { ReactNode } from 'react';
import { Brand } from './Brand';

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-side">
        <Brand />
        <p className="auth-tagline">Everything on campus, one login.</p>
      </aside>
      <main className="auth-main">
        <div className="auth-form">{children}</div>
      </main>
    </div>
  );
}
