import { defineConfig } from 'vitest/config';

// Only this app's tests. The backend in server/ has its own (Jest).
export default defineConfig({ test: { include: ['tests/**/*.test.ts'] } });
