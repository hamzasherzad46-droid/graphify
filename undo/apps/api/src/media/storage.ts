import { mkdir, readFile, rm, writeFile, copyFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { Config } from '../config';
import type { Pool } from '../db';

export interface MediaStorage {
  readonly kind: 'local' | 'database' | 's3';
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
  copy(fromKey: string, toKey: string): Promise<void>;
}

/**
 * Keys look like photos/<uuid>/<uuid>.jpg (also evidence/ and chat/, _thumb or _preview copies, and .wav voice messages);
 * anything else is rejected before touching disk.
 */
const KEY_PATTERN = /^(photos|evidence|chat)\/[0-9a-f-]{36}\/[0-9a-f-]{36}((_thumb|_preview)?\.jpg|\.wav)$/;

export function isValidMediaKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

/**
 * Stores media on local disk. Development only: production refuses to start with it because
 * files would live on a single server with no backups or CDN.
 */
export class LocalDiskStorage implements MediaStorage {
  readonly kind = 'local';
  private readonly root: string;

  constructor(rootDir: string) {
    this.root = resolve(rootDir);
  }

  private pathFor(key: string): string {
    if (!isValidMediaKey(key)) throw new Error(`Invalid media key: ${key}`);
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root + sep)) throw new Error(`Media key escapes storage root: ${key}`);
    return p;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const p = this.pathFor(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, data);
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.pathFor(key));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }

  async copy(fromKey: string, toKey: string): Promise<void> {
    const to = this.pathFor(toKey);
    await mkdir(dirname(to), { recursive: true });
    try {
      await copyFile(this.pathFor(fromKey), to);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  }
}

/**
 * Stores media in Postgres. For hosting without a lasting disk, such as a free test copy, where
 * files written to disk vanish on every restart. Production refuses it: photos belong in object
 * storage behind a CDN, not in the database.
 */
export class DatabaseStorage implements MediaStorage {
  readonly kind = 'database';
  constructor(private readonly pool: Pool) {}

  private check(key: string): string {
    if (!isValidMediaKey(key)) throw new Error(`Invalid media key: ${key}`);
    return key;
  }

  async put(key: string, data: Buffer): Promise<void> {
    await this.pool.query(
      `insert into media_objects (key, data) values ($1, $2) on conflict (key) do update set data = excluded.data`,
      [this.check(key), data],
    );
  }

  async get(key: string): Promise<Buffer | null> {
    const { rows } = await this.pool.query<{ data: Buffer }>(`select data from media_objects where key = $1`, [
      this.check(key),
    ]);
    return rows[0]?.data ?? null;
  }

  async delete(key: string): Promise<void> {
    await this.pool.query(`delete from media_objects where key = $1`, [this.check(key)]);
  }

  async copy(fromKey: string, toKey: string): Promise<void> {
    await this.pool.query(
      `insert into media_objects (key, data) select $2, data from media_objects where key = $1
       on conflict (key) do update set data = excluded.data`,
      [this.check(fromKey), this.check(toKey)],
    );
  }
}

export function createStorage(config: Config, pool: Pool): MediaStorage {
  return config.media.storage === 'database' ? new DatabaseStorage(pool) : new LocalDiskStorage(config.media.localDir);
}
