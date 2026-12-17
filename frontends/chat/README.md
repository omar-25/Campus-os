# Student Chat frontend

Join course rooms, chat live and coordinate in subgroups. Student Chat uses React, TypeScript and Vite with the shared Campus OS session and theme.

## How it fits in

Auth serves the shared browser origin. Its development proxy forwards `/chat/` to this workspace. The frontend uses `@campus-os/web-session` for sign-in, return navigation and token expiry, and `@campus-os/web-theme` for the sidebar, typography and form controls. Links between campus apps are page loads. React Router handles navigation within Chat.

## Run it

Install dependencies at the repository root with `npm ci`. Start Gateway, Auth and Student Chat with their own configured service environments. Auth, Gateway and Student Chat must use the same signing key.

```bash
npm run start:dev -w api-gateway
npm run start:dev -w auth
npm run start:dev -w student-chat
npm run dev:frontend
```

Run the commands in separate terminals. Open **http://localhost:3000/chat/**. Auth serves port 3000, Food uses 3001 and Chat uses 3002 with `strictPort`. The port 3002 origin has a separate browser session.

| Environment variable | Workspace | Default |
| --- | --- | --- |
| `CHAT_FRONTEND_URL` | Auth frontend | `http://localhost:3002` |
| `VITE_API_URL` | Chat frontend | `http://localhost:4000/api` |
| `VITE_CHAT_SOCKET_URL` | Chat frontend | `http://localhost:4002` |

The `VITE_` values are public browser addresses. Store service credentials in the backend environments. Gateway needs the configured upstreams expected by the integration branch, including `FOOD_SERVICE_URL`.

```bash
npm test -w chat-frontend
npm run lint -w chat-frontend
npm run build -w chat-frontend
npm run check:boundaries
```

## Pages and permissions

| Path | Who | What |
| --- | --- | --- |
| `/chat/` and `/chat/rooms` | Students | Enrolled courses, joined rooms and the first joined course room |
| `/chat/rooms/:roomId` | Room members | Course or subgroup conversations. Students with parent-room membership can request subgroups |
| `/chat/manage` and `/chat/manage/:roomId` | Administrators | Manage course rooms, subgroups, membership, and live conversations |
| `/chat/subgroup-requests` | Administrators | Review pending requests, approve them, or reject them with a reason |

Signed-out visitors go to Auth with a return URL. The expired-session state offers sign-in at the same return URL. Students can delete their own messages. Administrators can view and participate in conversations, manage members, and delete messages. The backend enforces authorization.

## REST and Socket.IO

All REST calls use Gateway under `/api/chat`. Students discover published rooms with `GET /rooms/available` and join with `POST /rooms/join/:courseId`. Enrollment governs self-service joins. An administrator can also grant membership to a specific room. `POST /rooms/subgroups` submits a request for approval when the student has valid parent-room membership. `GET /rooms/subgroup-requests` lists the student's decisions. Enrolled students can discover and join existing subgroups using `GET /rooms/:parentRoomId/subgroups` and `POST /rooms/subgroups/:subgroupId/join`. History and deletion use `GET /messages/:roomId` and `DELETE /messages/:messageId`.

Admins manage course rooms and subgroups under `/admin/rooms`. Account lookup uses the existing exact-email Auth API. Deleting a course room removes its subgroups, messages, and memberships in one transaction. A mute applies to the selected room and allows reading. A course kick also removes subgroup memberships and evicts affected socket subscriptions before the change commits. Students can rejoin an existing course room while enrolled.

Socket.IO connects directly to Student Chat with the session token in `handshake.auth.token`. The client joins after the server's `connected` event and leaves when switching rooms. It uses `sendMessage` for acknowledged sends, `newMessage` for live content, `messageDeleted` for removal and `exception` for socket errors. `roomMuteChanged` synchronizes the composer, and `roomAccessRevoked` removes a room after a kick or deletion. Reconnection rejoins the room and refreshes history. Message IDs reconcile history and live events.

## Known limitations

- Student Chat reads a mock roster until Course Planner integration is available. Local development can use `CHAT_DEV_ENROLLMENTS` in the service's ignored environment file.
- History includes up to 50 messages. Name-based account search and student-safe display-name lookup depend on new Auth contracts. Where no trusted name is available, Chat shows the account ID.
- Socket.IO currently connects directly to Student Chat. Gateway WebSocket routing requires coordination with Ahmed. Presence, typing, and join/kick coordination are scoped to a single Chat instance.
