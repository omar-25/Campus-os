import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // Micro frontends: every Campus OS frontend is served from this origin, each
  // under its own path, so they share the session in localStorage and the
  // gateway's single allowed origin. Here, in dev and preview, this server
  // forwards each frontend's path to that frontend's own server.
  const proxy = {
    // /food and /food/..., but not e.g. /foodie.
    '^/food(/|$|\\?)': {
      target: env.FOOD_FRONTEND_URL ?? 'http://localhost:3001',
      ws: true, // the food app's hot reload
      // The food app is served at /food/; a bare /food would be a 404 there.
      rewrite: (path: string) => path.replace(/^\/food(?=\?|$)/, '/food/'),
    },
    '^/deadlines(/|$|\\?)': {
      target: env.DEADLINES_FRONTEND_URL ?? 'http://localhost:3002',
      ws: true, // the deadlines app's hot reload
      // The deadlines app is served at /deadlines/; a bare /deadlines would be a 404 there.
      rewrite: (path: string) => path.replace(/^\/deadlines(?=\?|$)/, '/deadlines/'),
    },
    '^/complaints(/|$|\\?)': {
      target: env.COMPLAINTS_FRONTEND_URL ?? 'http://localhost:3004',
      ws: true,
      rewrite: (path: string) => path.replace(/^\/complaints(?=\?|$)/, '/complaints/'),
    },
  };

  return {
    plugins: [react()],
    // The gateway only accepts requests from FRONTEND_URL, so never pick another port.
    server: { port: 3000, strictPort: true, proxy },
    preview: { port: 3000, strictPort: true, proxy },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './test/setup.ts',
    },
  };
});
