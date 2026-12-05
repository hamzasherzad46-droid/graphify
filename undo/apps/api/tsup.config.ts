import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/scripts/migrate.ts', 'src/scripts/create-staff.ts', 'src/scripts/reset-staff-two-step.ts', 'src/scripts/seed-dev.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  clean: true,
  sourcemap: true,
  // Bundle the workspace package (TypeScript source); keep real dependencies external.
  noExternal: ['@undo/shared'],
});
