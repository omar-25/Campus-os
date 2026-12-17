import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

/**
 * Every Campus OS frontend is served from the same origin (each under its
 * own path), so they all read the one session the auth frontend stores here.
 */
export const STORAGE_KEY = 'campus-os.session';

/** Where signed-out users go. The auth frontend owns this page. */
export const SIGN_IN_PATH = '/signin';

const MAX_TIMEOUT_MS = 2 ** 31 - 1; // setTimeout fires at once above this

export const ROLES = {
  student: 'Student',
  admin: 'Admin',
  restaurant_staff: 'Restaurant staff',
  alumni: 'Alumni',
  club_member: 'Club member',
  lecturer: 'Lecturer',
} as const;

export type Role = keyof typeof ROLES;

export interface User {
  id: string;
  name: string;
  email: string;
  roles: Role[];
}

export interface Session {
  accessToken: string;
  user: User;
}

/** Expiry time in milliseconds, or 0 when the token can't be read. */
export function tokenExpiry(token: string): number {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return Number(JSON.parse(atob(payload)).exp) * 1000 || 0;
  } catch {
    return 0;
  }
}

function readStored(): Session | null {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    return stored?.accessToken && stored.user?.roles ? stored : null;
  } catch {
    return null;
  }
}

/**
 * A path on this origin to return to after signing in, or null. Anything
 * else (`//evil.example`, `https://...`, `/\evil`) is refused, so the
 * parameter can't send people to another site.
 */
export function safeReturnPath(value: string | null | undefined) {
  if (!value || !value.startsWith('/') || /^\/[/\\]/.test(value)) return null;
  return value;
}

/** The sign-in page, asking it to come back to `returnTo` afterwards. */
export function signInUrl(returnTo?: string) {
  const path = safeReturnPath(returnTo);
  return path
    ? `${SIGN_IN_PATH}?next=${encodeURIComponent(path)}`
    : SIGN_IN_PATH;
}

interface SessionValue {
  session: Session | null;
  /** True when the last session ended by itself, not by signing out. */
  expired: boolean;
  start: (login: Session) => void;
  signOut: () => void;
  /**
   * Runs a request with the token, and ends the session if it was rejected:
   * any error with `status: 401` counts.
   */
  withToken: <T>(call: (token: string) => Promise<T>) => Promise<T>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(() => {
    const stored = readStored();
    const valid = stored && tokenExpiry(stored.accessToken) > Date.now();
    return { session: valid ? stored : null, expired: !!stored && !valid };
  });
  const { session, expired } = state;

  const start = useCallback((login: Session) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(login));
    setState({ session: login, expired: false });
  }, []);

  const end = useCallback((byItself: boolean) => {
    localStorage.removeItem(STORAGE_KEY);
    setState({ session: null, expired: byItself });
  }, []);

  // An expired session found at startup must not be reported again on reload.
  useEffect(() => {
    if (expired) localStorage.removeItem(STORAGE_KEY);
  }, [expired]);

  useEffect(() => {
    if (!session) return;
    const left = tokenExpiry(session.accessToken) - Date.now();
    const timer = setTimeout(() => end(true), Math.min(left, MAX_TIMEOUT_MS));
    return () => clearTimeout(timer);
  }, [session, end]);

  // Signing in or out in one tab, or in another frontend, applies here too.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) {
        setState({ session: readStored(), expired: false });
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      session,
      expired,
      start,
      signOut: () => end(false),
      withToken: async (call) => {
        try {
          return await call(session?.accessToken ?? '');
        } catch (error) {
          if ((error as { status?: unknown } | null)?.status === 401) {
            end(true);
          }
          throw error;
        }
      },
    }),
    [session, expired, start, end],
  );

  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession needs a SessionProvider');
  return value;
}
