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

`npm test`, `npm run build` and `npm run lint` take the same `-w auth-frontend`.

## Pages

| Path | Who | What |
| --- | --- | --- |
| `/signin`, `/signup` | Signed out | Sign-up signs the new user in |
| `/` | Signed in | Name, email, roles, sign out |
| `/accounts` | Admins | Find an account by email, add and remove roles |

Sign-up cannot create an admin. Give the first one the role in MongoDB:
`db.users.updateOne({ email: "..." }, { $addToSet: { roles: "admin" } })`

## Session

The access token and user are kept in `localStorage` under `campus-os.session`
as `{ accessToken, user }`. Other Campus OS frontends on the same origin can
read it. Any script on the page can read it too, so never render untrusted HTML.
The session ends when the token expires or the service rejects it.

The frontend only hides admin pages. The auth service enforces the roles.
