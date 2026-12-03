import { existsSync } from 'node:fs';

/** Loads .env from the working directory for local development (never required in production). */
export function loadDotEnv(): void {
  if (existsSync('.env')) process.loadEnvFile('.env');
}
