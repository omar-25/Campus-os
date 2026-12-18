import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/complaints/',
  plugins: [react()],
  server: { port: 3004, strictPort: true },
  preview: { port: 3004, strictPort: true },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './test/setup.ts',
  },
});
