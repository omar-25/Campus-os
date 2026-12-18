import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/help/',
  plugins: [react()],
  server: { port: 3003, strictPort: true },
  preview: { port: 3003, strictPort: true },
  test: { environment: 'jsdom', globals: true, setupFiles: './test/setup.ts' },
});
