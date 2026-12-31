import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Test runner config only — `npm run build` still uses vite.config.js.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.jsx'],
    css: false,
  },
});
