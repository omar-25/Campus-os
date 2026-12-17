import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// A micro frontend served under /food/ on the shared Campus OS origin. Open it
// through the auth frontend (http://localhost:3000/food/), which forwards /food
// here: that keeps the signed-in session and the gateway's allowed origin.
export default defineConfig({
  base: '/food/',
  plugins: [react()],
  server: { port: 3001, strictPort: true },
  preview: { port: 3001, strictPort: true },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './test/setup.ts',
  },
});
