import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    env: { EXPO_PUBLIC_MODE: 'preview' },
  },
});
