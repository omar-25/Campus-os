# Food frontend

Order food from campus shops, follow the order live, and run a shop.
React, TypeScript and Vite. It talks to the API gateway only, like every
Campus OS frontend.

## How it fits in (micro frontends)

Each Campus OS frontend is its own app with its own build, but they are all
served from **one origin**, each under its own path. This one lives at
`/food/`, and the auth frontend owns `/` (sign-in and account pages). One
origin means:

- one sign-in: the session in `localStorage` (`campus-os.session`) is shared;
- the gateway allows that single origin (`FRONTEND_URL`), so no CORS changes.

Moving between frontends is a page load. Signed-out visitors are sent to
`/signin?next=/food/...` and come back after signing in.

Shared code lives in `packages/`, never in another frontend:
`@campus-os/web-session` (the session) and `@campus-os/web-theme` (the look).

## Run it

From the repository root, with the gateway, auth and food-ordering services
running (`npm run dev` starts all of them and both frontends):

```bash
npm run dev -w food-frontend   # serves :3001, but open it through :3000
npm run dev -w auth-frontend   # http://localhost:3000, forwards /food to :3001
```

Open **http://localhost:3000/food/**. Opening :3001 directly won't work: that
origin has no session, and the gateway refuses it.

In production, serve each build under its path on one host (for example a
reverse proxy sending `/food/` to this build and everything else to the auth
build), with a fallback to `index.html` for client-side routes.

`npm test`, `npm run build` and `npm run lint` take the same `-w food-frontend`.

## Pages

| Path (under `/food`) | Who | What |
| --- | --- | --- |
| `/shops`, `/shops/:id` | Students | Shops, menus with offer prices, the cart |
| `/checkout` | Students | Pay with a sandbox test card |
| `/orders`, `/orders/:id` | Students (and the shop's staff) | Order history; live status and pickup code |
| `/manage` | Restaurant staff, admins | The shops you run; admins also create shops |
| `/manage/:id` | Restaurant staff, admins | Order board, menu editor, open/close; admins also assign staff |

The frontend only hides pages. The food service checks roles on every request.

## Things worth knowing

- **Payments are sandbox only.** The two test cards are the fake provider's
  `fake_success` and `fake_declined`. `fake_pending` is not offered, since only
  a signed webhook can settle it.
- **Paying is idempotent.** Each cart carries an `Idempotency-Key`, kept in
  `sessionStorage` with the cart. If a payment gets no answer, "Try the
  payment again" resends the same key, so the student is never charged twice.
  The key changes when the cart changes or an attempt ends.
- **Live tracking** reads the service's Server-Sent Events with `fetch` (not
  `EventSource`, which can't send the Bearer header). The stream reconnects
  by itself; each connection starts with the current status.
- **The staff board** checks for new orders every 5 seconds. Only single
  orders have a live stream in the service.
- **Staff names** come from the auth service (`GET /auth/users/lookup?ids=`,
  admins only), since the food service stores staff as user IDs. Staff
  without the Restaurant staff role are flagged.
- Tests render in `StrictMode` like the app, which catches effects that break
  when React mounts a component twice.
