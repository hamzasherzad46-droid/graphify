import type { Queryable } from '../db';

/** A cached answer from an outside service, if it is younger than `maxAgeSeconds`. */
export async function cacheGet<T>(db: Queryable, key: string, maxAgeSeconds: number): Promise<T | null> {
  const { rows } = await db.query<{ value: T }>(
    `select value from external_cache where key = $1 and fetched_at > now() - make_interval(secs => $2)`,
    [key, maxAgeSeconds],
  );
  return rows[0]?.value ?? null;
}

export async function cachePut(db: Queryable, key: string, value: unknown): Promise<void> {
  await db.query(
    `insert into external_cache (key, value) values ($1, $2)
     on conflict (key) do update set value = excluded.value, fetched_at = now()`,
    [key, JSON.stringify(value)],
  );
}

/** Nothing is kept longer than the longest use (30 days, for area names). */
export async function pruneExternalCache(db: Queryable): Promise<void> {
  await db.query(`delete from external_cache where fetched_at < now() - interval '31 days'`);
}
