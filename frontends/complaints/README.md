# Campus OS Complaints

Complaints is a React and Vite microfrontend served by the Campus OS frontend at `/complaints/`. It uses the shared theme, sidebar and session. All complaint requests go through the authenticated API Gateway. The standalone Next.js version is maintained separately.

## Run locally

1. Run `npm ci` at the monorepo root.
2. Set up the gateway, Auth and Food environment files from their examples as you would for the Campus OS homepage. Copy `services/complaints/.env.example` to `services/complaints/.env`. Use the same `JWT_SECRET` as Auth and the gateway, and set `COMPLAINTS_MONGO_URI` to your MongoDB or Atlas URI.
3. Run `npm run start:dev -w complaints-service` in one terminal and `npm run dev` at the root in another.
4. Open [Complaints on the Campus OS origin](http://localhost:3000/complaints/). The auth frontend returns you to Complaints after sign-in.

The service listens on port 4020 and selects the `campus_complaints` database and `complaints` collection. The frontend dev server listens on port 3004 and is proxied by the Campus OS frontend. For production, serve the compiled frontend at `/complaints/` on the shared origin with an SPA fallback for its page routes.

## Pages and permissions

| Path | Role | What it does |
| --- | --- | --- |
| `/complaints/mine` | Student | Submit and follow your own complaints |
| `/complaints/admin` | Admin | View the queue, send replies and update status |

Courses require a course code. Anonymous complaints remain linked to their owner for student access. The admin API withholds the owner's account identifier for anonymous complaints. Status advances from open to in progress to resolved.

## Gateway API

| Method | Path | Role |
| --- | --- | --- |
| POST | `/api/complaints` | Student |
| GET | `/api/complaints`, `/api/complaints/:id` | Student |
| GET | `/api/complaints/updates` | Student |
| GET | `/api/complaints/admin`, `/api/complaints/admin/:id` | Admin |
| POST | `/api/complaints/admin/:id/replies` | Admin |
| PATCH | `/api/complaints/admin/:id/status` | Admin |

The updates endpoint returns the signed-in student's complaints and a revision. The browser reconnects with `?revision=<revision>` and the server waits up to five seconds for a change, within the gateway's ten-second proxy timeout. It returns a fresh snapshot when a reply, status change or submission updates that student's list. An idle wait returns HTTP 204 and the browser reconnects. Polling pauses on hidden pages and resumes when visible. The admin queue refreshes after successful actions.

## Checks

Run `npm test -w complaints-frontend`, `npm run lint -w complaints-frontend`, `npm run build -w complaints-frontend`, `npm run build -w complaints-service` and `npm run check:boundaries` from the repo root.
