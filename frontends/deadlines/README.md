# Deadlines frontend

Students can add, edit, complete, and delete their assignment and exam
deadlines. The tracker groups deadlines by due date and shows reminders for
unfinished work due within 24 hours.

## How it fits in (micro frontends)

Deadlines is a React, TypeScript, and Vite app served at `/deadlines/` on the
same origin as Campus OS Auth and Food. It uses the shared session and theme,
and opens other apps with full page navigation. Signed-out users go to Campus
OS sign-in and return to the original Deadlines page afterward.

The browser talks to the gateway at `/api/deadlines`. The NestJS service
validates the Campus OS token and limits reads and changes to the signed-in
student's records.

## Run it

Run `npm install` at the repository root. Configure the existing Campus OS
services from their environment examples. In the gateway, use
`DEADLINES_SERVICE_URL=http://localhost:4010` for the default Deadline service.
Configure the Deadline service environment using its example. Use the same
`JWT_SECRET` as Auth and the gateway, and set `DEADLINE_MONGO_URI` to your
Deadline Tracker MongoDB connection. The service selects its existing
`cluster0` database.

In separate terminals at the repository root, run:

```bash
npm run dev
npm run start:dev -w deadline-tracker
```

Open [Deadlines](http://localhost:3000/deadlines/). Vite serves this app on
port 3002, and the Auth frontend forwards requests from port 3000. Production
hosting should serve the Deadlines build under `/deadlines/` on the shared
origin, with a fallback to its `index.html`.

## Pages

| Path | Who | What |
| --- | --- | --- |
| `/deadlines/` | Students | Manage and track deadlines and reminders |

## Things worth knowing

- Students enter due dates in their local time zone. The API stores timestamps
  in UTC. The browser displays dates in its local format.
- The backend records at most one reminder per unfinished deadline. The
  tracker checks for updates every 15 seconds while visible.
- Run `npm test -w deadlines-frontend`, `npm run lint -w deadlines-frontend`,
  and `npm run build -w deadlines-frontend` from the repository root.
