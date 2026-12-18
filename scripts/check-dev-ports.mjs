import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { parseEnv } from 'node:util';

const services = [
  ['api-gateway', 4000],
  ['auth', 3001],
  ['student-chat', 4002],
  ['help-hub', 4003],
  ['food-ordering', 4004],
];
const listeners = new Map([
  ['Auth frontend', 3000],
  ['Food frontend', 3001],
  ['Chat frontend', 3002],
  ['Help Hub frontend', 3003],
]);

for (const [service, defaultPort] of services) {
  const file = new URL(`../services/${service}/.env`, import.meta.url);
  const config = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
  listeners.set(service, Number(process.env.PORT ?? config.PORT ?? defaultPort));
}

function portError(port) {
  return new Promise((resolve) => {
    const server = createServer((socket) => socket.destroy());
    server.once('error', ({ code }) => resolve(code));
    server.listen(port, () => server.close(() => resolve(null)));
  });
}

const byPort = new Map();
for (const [name, port] of listeners) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`${name} has an invalid PORT.`);
    process.exitCode = 1;
    continue;
  }
  const names = byPort.get(port) ?? [];
  names.push(name);
  byPort.set(port, names);
}

await Promise.all(Array.from(byPort, async ([port, names]) => {
  const error = await portError(port);
  if (error) {
    console.error(`Port ${port} is ${error === 'EADDRINUSE' ? 'occupied' : `unavailable (${error})`} for ${names.join(', ')}.`);
    process.exitCode = 1;
  }
  if (names.length > 1) {
    console.error(`Port ${port} is configured for multiple apps: ${names.join(', ')}.`);
    process.exitCode = 1;
  }
}));

if (!process.exitCode) console.log('Campus OS development ports are available.');
