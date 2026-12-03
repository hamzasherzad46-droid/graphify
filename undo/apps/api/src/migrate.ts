import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool } from './db';

/** apps/api/migrations, whether running from src/ (tsx) or a bundled dist/ file. */
export const MIGRATIONS_DIR =
  ['../migrations', '../../migrations']
    .map((rel) => fileURLToPath(new URL(rel, import.meta.url)))
    .find((dir) => existsSync(join(dir, '0001_init.sql'))) ?? join(process.cwd(), 'migrations');

/** Applies pending SQL migrations in filename order, each in its own transaction. */
export async function migrate(pool: Pool, dir = MIGRATIONS_DIR): Promise<string[]> {
  const client = await pool.connect();
  try {
    await client.query(`select pg_advisory_lock(hashtext('undo-migrations'))`);
    await client.query(
      `create table if not exists schema_migrations (version text primary key, applied_at timestamptz not null default now())`,
    );
    const applied = new Set(
      (await client.query<{ version: string }>(`select version from schema_migrations`)).rows.map((r) => r.version),
    );
    const files = (await readdir(dir)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
    const ran: string[] = [];
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await readFile(join(dir, file), 'utf8');
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query(`insert into schema_migrations (version) values ($1)`, [file]);
        await client.query('commit');
        ran.push(file);
      } catch (err) {
        await client.query('rollback');
        throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
      }
    }
    return ran;
  } finally {
    await client.query(`select pg_advisory_unlock(hashtext('undo-migrations'))`).catch(() => undefined);
    client.release();
  }
}
