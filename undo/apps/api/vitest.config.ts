import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Each test file creates and drops its own PostgreSQL database, so files can run in parallel.
    testTimeout: 30_000,
    hookTimeout: 60_000,
    include: ['test/**/*.test.ts'],
  },
});
