import type { Pool } from '../db';
import type { MediaStorage } from './storage';

/**
 * Deletes files queued in media_deletions (chat photos whose rows were removed by an unmatch, a
 * block or an account deletion). A file is only dequeued once its deletion succeeded, so a
 * failure is retried on the next run. Returns how many files were deleted.
 */
export async function purgeDeletedMedia(pool: Pool, storage: MediaStorage, batch = 500): Promise<number> {
  let done = 0;
  for (;;) {
    const { rows } = await pool.query<{ storage_key: string }>(
      `select storage_key from media_deletions order by queued_at limit $1`,
      [batch],
    );
    if (!rows.length) return done;
    const deleted: string[] = [];
    for (const r of rows) {
      try {
        await storage.delete(r.storage_key);
        deleted.push(r.storage_key);
      } catch {
        // Left in the queue for the next run.
      }
    }
    if (deleted.length) await pool.query(`delete from media_deletions where storage_key = any($1::text[])`, [deleted]);
    done += deleted.length;
    if (deleted.length < rows.length || rows.length < batch) return done;
  }
}

/** Runs the purge every minute. */
export function startMediaPurgeJob(
  pool: Pool,
  storage: MediaStorage,
  log: { error: (obj: unknown, msg: string) => void },
): () => void {
  const run = () => purgeDeletedMedia(pool, storage).catch((err) => log.error(err, 'Media purge failed'));
  const every = setInterval(run, 60_000);
  every.unref();
  return () => clearInterval(every);
}
