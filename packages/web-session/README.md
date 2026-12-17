# @campus-os/web-session

The signed-in session shared by every Campus OS frontend. They are all served
from one origin, so they read the same `localStorage` entry
(`campus-os.session`, `{ accessToken, user }`).

- `SessionProvider` / `useSession()`: the session, `start`, `signOut`, and
  `withToken(call)`, which ends the session when a request answers 401.
- `signInUrl(returnTo)`: the auth frontend's sign-in page, coming back to
  `returnTo` afterwards. `safeReturnPath` refuses anything off this origin.
- `ROLES`, `Role`, `User`, `Session`, `tokenExpiry`.

Source only (no build step): Vite and TypeScript read `src/index.tsx` directly.
Add it to a frontend with `npm install @campus-os/web-session -w <frontend>`.
