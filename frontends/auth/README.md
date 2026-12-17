# Auth frontend

Sign in, sign up, your account, and the admin page for account roles.
React, TypeScript and Vite. It talks to the API gateway only.

## Run it

From the repository root, with the auth service and the gateway running:

```bash
npm install
cp frontends/auth/.env.example frontends/auth/.env   # only if the gateway is not on port 4000
npm run dev -w auth-frontend                         # http://localhost:3000
```

The gateway must have `FRONTEND_URL=http://localhost:3000`, and its
`AUTH_SERVICE_URL` must match the auth service's `PORT`.

This server is also the front door for the other Campus OS frontends (micro
frontends on one origin): it forwards `/food` to the food frontend's dev
server (`FOOD_FRONTEND_URL`, default `http://localhost:3001`), in `dev` and
`preview`. See `frontends/food/README.md`.

`npm test`, `npm run build` and `npm run lint` take the same `-w auth-frontend`.

## Pages

| Path | Who | What |
| --- | --- | --- |
| `/signin`, `/signup` | Signed out | Sign-up signs the new user in |
| `/` | Signed in | Name, email, roles, sign out; a link to Food for students, staff and admins |
| `/accounts` | Admins | Find an account by email, add and remove roles |

Sign-up cannot create an admin. Give the first one the role in MongoDB:
`db.users.updateOne({ email: "..." }, { $addToSet: { roles: "admin" } })`

## Session

The access token and user are kept in `localStorage` under `campus-os.session`
as `{ accessToken, user }`. The code is in `packages/web-session`, which every
Campus OS frontend on this origin uses. Another frontend sends signed-out
users to `/signin?next=<its path>`; after signing in they go back there (only
paths on this origin are accepted). Any script on the page can read it too, so never render untrusted HTML.
The session ends when the token expires or the service rejects it.

The frontend only hides admin pages. The auth service enforces the roles.
