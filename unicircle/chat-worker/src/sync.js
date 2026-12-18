/**
 * The Hub's backup part: a copy of each student's study data, so it's safe if a phone is lost and
 * the same on every phone they sign in on. Items are stored one by one (a module, a lecture, a
 * deck…), each with the time it was last changed; the latest change wins. Deleted items are kept as
 * markers so other phones delete them too. Money, photos and recordings stay on the phone.
 *
 *   POST /api/sync/push  { changes: [{ kind, id, t, deleted?, data? }] }  -> { applied, older, rev, bytes }
 *   POST /api/sync/pull  { since }  -> { rev, items: [{ kind, id, t, deleted, data }], more }
 *
 * `t` is when the phone saw the change (milliseconds). `rev` counts every change to the account's
 * backup, so a phone asks only for what changed since it last looked.
 */
import { HttpError } from './util.js';

export const SYNC_SCHEMA = `
  CREATE TABLE IF NOT EXISTS sync_items (uid TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, t INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, data TEXT, size INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (uid, kind, id)) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS sync_by_rev ON sync_items (uid, rev);
  CREATE TABLE IF NOT EXISTS sync_meta (uid TEXT PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 0, bytes INTEGER NOT NULL DEFAULT 0);
`;

/** What can be backed up. Focus sessions and mock exam results join as the app gains them. */
export const SYNC_KINDS = new Set(['modules', 'sessions', 'assignments', 'lectures', 'decks', 'quizzes', 'exams', 'reminders', 'focus', 'mocks', 'meta']);
export const SYNC_ITEM_MAX = 400_000;
export const SYNC_QUOTA = 25_000_000;
const PULL_BUDGET = 700_000;

export const syncMethods = {
  syncAllowed(u) {
    if (u.suspended) throw new HttpError(403, 'Your account is suspended.', 'suspended');
    // Backups need a confirmed university email: it's how a new phone gets back into the account.
    if (this.codesOn && !u.verified) throw new HttpError(403, 'Confirm your university email to back up.', 'verify');
    if (!this.allow(`sync:${u.id}:h`, 400, 3_600_000)) throw new HttpError(429, 'Backing up too often. It will carry on shortly.', 'busy');
  },

  syncMeta(uid) {
    return this.sql.exec('SELECT rev, bytes FROM sync_meta WHERE uid = ?', uid).toArray()[0] || { rev: 0, bytes: 0 };
  },

  syncPush(u, body) {
    this.syncAllowed(u);
    const changes = Array.isArray(body.changes) ? body.changes : [];
    if (changes.length > 2000) throw new HttpError(400, 'Too many changes at once.');
    let { rev, bytes } = this.syncMeta(u.id);
    const applied = [];
    const older = [];
    for (const c of changes) {
      const kind = String(c?.kind || '');
      const id = String(c?.id || '');
      const t = Number(c?.t);
      if (!SYNC_KINDS.has(kind) || !id || id.length > 80 || !(t > 0) || t > Date.now() + 86_400_000) throw new HttpError(400, 'Invalid change.');
      const deleted = !!c.deleted;
      let data = null;
      if (!deleted) {
        if (!c.data || typeof c.data !== 'object' || Array.isArray(c.data)) throw new HttpError(400, 'Invalid change.');
        data = JSON.stringify(c.data);
        if (data.length > SYNC_ITEM_MAX) throw new HttpError(413, 'One item is too large to back up.', 'too-large');
      }
      const size = data ? data.length : 0;
      const cur = this.sql.exec('SELECT t, size FROM sync_items WHERE uid = ? AND kind = ? AND id = ?', u.id, kind, id).toArray()[0];
      // The latest change wins; an older one is ignored (the phone gets the newer one when it pulls).
      if (cur && cur.t > t) {
        older.push({ kind, id });
        continue;
      }
      const nextBytes = bytes - (cur?.size || 0) + size;
      if (size && nextBytes > SYNC_QUOTA) throw new HttpError(413, 'Your backup is full (25 MB).', 'quota');
      rev += 1;
      bytes = nextBytes;
      this.sql.exec(
        'INSERT INTO sync_items (uid, kind, id, rev, t, deleted, data, size) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (uid, kind, id) DO UPDATE SET rev = excluded.rev, t = excluded.t, deleted = excluded.deleted, data = excluded.data, size = excluded.size',
        u.id,
        kind,
        id,
        rev,
        t,
        deleted ? 1 : 0,
        data,
        size,
      );
      applied.push({ kind, id, rev });
    }
    this.sql.exec('INSERT INTO sync_meta (uid, rev, bytes) VALUES (?, ?, ?) ON CONFLICT (uid) DO UPDATE SET rev = excluded.rev, bytes = excluded.bytes', u.id, rev, bytes);
    return { applied, older, rev, bytes };
  },

  syncPull(u, body) {
    this.syncAllowed(u);
    const since = Math.max(0, Number(body.since) || 0);
    const items = [];
    let size = 0;
    let more = false;
    for (const r of this.sql.exec('SELECT kind, id, rev, t, deleted, data, size FROM sync_items WHERE uid = ? AND rev > ? ORDER BY rev', u.id, since)) {
      if (items.length && size + r.size > PULL_BUDGET) {
        more = true;
        break;
      }
      size += r.size;
      items.push({ kind: r.kind, id: r.id, rev: r.rev, t: r.t, deleted: !!r.deleted, ...(r.deleted ? {} : { data: JSON.parse(r.data) }) });
    }
    const { rev, bytes } = this.syncMeta(u.id);
    // With more to come, the phone asks again from the last item it got.
    return { rev: more ? items[items.length - 1].rev : rev, items, more, bytes };
  },

  syncDelete(uid) {
    this.sql.exec('DELETE FROM sync_items WHERE uid = ?', uid);
    this.sql.exec('DELETE FROM sync_meta WHERE uid = ?', uid);
  },

  /** For Download my data: everything in the backup. */
  syncExport(u) {
    const out = {};
    for (const r of this.sql.exec('SELECT kind, data FROM sync_items WHERE uid = ? AND deleted = 0 ORDER BY kind, rev', u.id)) (out[r.kind] ??= []).push(JSON.parse(r.data));
    return out;
  },
};
