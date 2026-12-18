# Help Hub frontend

Help Hub is a client-rendered React workspace at `/help/`. Auth serves the shared browser origin and forwards Help Hub to Vite on port 3003. The browser sends Help Hub API requests to Gateway on `/api/help/`; Gateway forwards them to the existing service on port 4003.

From the repository root, install with `npm ci` and start the stack with `npm run dev`. It checks the development ports before launching the services and frontends. You can also run `npm run dev:services` and `npm run dev:frontend` separately. Open `http://localhost:3000/help/` through Auth to keep the shared browser session. `VITE_API_URL` defaults to `http://localhost:4000/api` and `HELP_FRONTEND_URL` in the Auth frontend defaults to `http://localhost:3003`.

If Auth startup fails with `querySrv ECONNREFUSED`, opt into a process-local DNS override from the repository root in PowerShell:

```powershell
$env:NODE_ENV = 'development'
$dnsPreload = (Resolve-Path 'scripts/dev-dns.cjs').Path.Replace('\', '/')
$env:NODE_OPTIONS = ('{0} --require="{1}"' -f $env:NODE_OPTIONS, $dnsPreload).Trim()
npm run dev
```

The preload switches only Auth's development Node processes to Google DNS. The same shell configuration works with `npm run start:dev -w auth` when starting Auth separately. Use a fresh shell to return to the default resolver.

Students can post, reply, and delete their own content. Administrators moderate through the same discussion view. A user with both roles can also post and reply. My Posts and categories filter the supplied API results locally. Keyword search uses the backend search route. The feed API does not include reply counts. A discussion shows the count of its loaded replies.

The current session supplies the signed-in user's name. Other authors appear by a shortened account ID until Auth supplies a privacy-scoped display-name lookup for Help Hub participants. This frontend uses the existing reply notification boundary. External delivery still requires Notification Service integration.
