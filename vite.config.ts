/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks: {
          charts: ['recharts'],
        },
      },
    },
  },
  worker: { format: 'es' },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    // Hermetic tests: never inherit real Flagsmith keys from a developer's .env (no network calls).
    env: { VITE_FLAGSMITH_ENVIRONMENT_KEY: '', VITE_ENABLE_VISITOR_TRIALS: '', VITE_FLAGSMITH_EXPERIMENT_URL: '' },
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
