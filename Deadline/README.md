# Campus OS Deadline Tracker

This workspace contains the standalone Next.js deadline microfrontend in `apps/deadlines-web` and its NestJS HTTP service in `services/deadlines`. The app follows the Campus OS Deadlines mockup and uses a dedicated MongoDB database.

## Run locally

Use Node.js 22 or newer.

```sh
npm ci
docker compose up -d deadlines-db
npm run dev:demo
```

Open [Deadlines](http://127.0.0.1:3000/deadlines). The NestJS service listens on port 4010. To use a locally installed MongoDB, start `mongod` in a separate terminal and omit the Docker command. For example:

```sh
mkdir -p .local/mongodb
mongod --bind_ip 127.0.0.1 --port 27017 --dbpath .local/mongodb
```

The service selects the `cluster0` database and its `deadlines` collection. To use a different MongoDB server or Atlas deployment, set `DEADLINE_MONGO_URI` in `services/deadlines/.env` to its connection string.

The explicit demo command provides a local student account for the loopback-only frontend and service. It is meant for development with demo data. The application does not use a demo identity in production builds. Workspace-specific settings are listed in each `.env.example` file. The service reads `.env` and Next.js reads `.env.local` in their respective workspaces.

```sh
npm run typecheck
npm run build
```

## Behavior

- **DEAD-01** lets students create, edit, and delete their own assignment or exam deadlines. The form records a title, course, type, and due date and time. The service validates that a new or edited due date is in the future.
- **DEAD-02** sorts deadlines by due date. The page groups unfinished deadlines into Overdue, Due soon (under seven days), and Later, and shows completed deadlines in Done. Students can also mark an item unfinished again.
- **DEAD-03** raises one reminder per unfinished deadline. The NestJS scheduler checks every 15 seconds for deadlines that have entered their 24-hour reminder window. A deadline added within 24 hours qualifies at the next check. Editing a deadline whose reminder was already raised does not create another reminder. The MongoDB write is conditional, so repeated checks do not send or overwrite the same reminder. The page shows reminders for unfinished deadlines still due within 24 hours and refreshes every 15 seconds while visible.

The form interprets dates in the student's local time zone. The API accepts an ISO 8601 date and time with an offset and stores it in UTC. The page shows exact due times in Cairo time.

## API and shared integration

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/deadlines` | List the signed-in student's deadlines |
| POST | `/deadlines` | Create a deadline |
| PUT | `/deadlines/:id` | Replace editable deadline fields |
| PATCH | `/deadlines/:id/completion` | Set completion with `{ "completed": true }` or `false` |
| DELETE | `/deadlines/:id` | Delete a deadline |

Create and update accept `title`, `course`, `kind` (`assignment` or `exam`), and `dueAt`. Responses add `id`, `completedAt`, and `reminderRaisedAt`. Audit and internal ownership fields stay in the service. All reads and changes are scoped to the verified student.

The shared Auth and API Gateway contracts are still pending. The standalone service currently verifies short-lived HS256 student tokens with issuer `campus-os`, audience `campus-os-deadlines`, and `sub`, `exp`, and `role: student` claims. Set `DEADLINE_JWT_SECRET` on the service to a dedicated signing secret of at least 32 characters when using externally issued tokens. The Next.js server forwards the Authorization header or the `campus_os_access_token` session cookie. `DEADLINE_SERVICE_URL` configures its upstream service. `DEADLINE_WEB_ORIGIN` can set the expected public origin for cookie-authenticated mutations behind a proxy.

The private list renders on the server for each signed-in student. Edits, completion, deletion, and refreshing reminders run from the browser. The local reminder state is stored in MongoDB so it survives a service restart. The shared Notifications connection and team real-time transport can be wired once the team agrees on those contracts. The deadline page uses manual entry in accordance with the release scope.

Implementation references [NestJS scheduling](https://docs.nestjs.com/techniques/task-scheduling), [NestJS MongoDB integration](https://docs.nestjs.com/techniques/mongodb), and [Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers).
