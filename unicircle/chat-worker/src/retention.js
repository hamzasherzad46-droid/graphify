/**
 * The Hub's clean-up: keeps data no longer than the privacy policy says.
 *
 *   Accounts not opened for INACTIVE_DAYS (default 2 years) are deleted, with everything in them,
 *   unless they're paying for Plus (or are the admin or App Review's demo accounts).
 *   Reports are deleted after REPORT_DAYS (default 1 year).
 *   Crash reports are deleted after ERROR_DAYS (default 90 days), and only the latest 500 are kept.
 *   AI usage counts are kept for the current month and the 12 before it.
 *   A suspended account's email fingerprint (which stops it signing up again) goes after BAN_DAYS
 *   (default 2 years).
 *
 * It runs at most every PURGE_EVERY_MS (default 6 hours), when the server is in use anyway.
 */
import { now } from './util.js';
import { monthKey } from './plans.js';

const DAY = 86_400_000;
const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

export const retentionMethods = {
  // A method, not a getter: Object.assign copies a getter's value once instead of the getter.
  retentionRules() {
    const e = this.env || {};
    const inactive = num(e.INACTIVE_DAYS, 730) * DAY;
    return {
      inactive,
      reports: num(e.REPORT_DAYS, 365) * DAY,
      errors: num(e.ERROR_DAYS, 90) * DAY,
      bans: num(e.BAN_DAYS, 730) * DAY,
      every: num(e.PURGE_EVERY_MS, 6 * 3_600_000),
      // How often "last opened" is written: often enough to be accurate, rarely enough to be cheap.
      touch: Math.min(12 * 3_600_000, inactive / 4),
    };
  },

  /** Remember when someone last used UniCircle (written at most every 12 hours). */
  touch(u) {
    const t = Date.now();
    if (u.seenAt && t - Date.parse(u.seenAt) < this.retentionRules().touch) return;
    u.seenAt = now();
    this.saveUser(u);
  },

  purgeOld(force = false) {
    const r = this.retentionRules();
    const t = Date.now();
    if (!force && this.lastPurge && t - this.lastPurge < r.every) return null;
    this.lastPurge = t;
    const cutoff = (ms) => new Date(t - ms).toISOString();

    // Accounts nobody has opened for a long time. Accounts from before "last opened" was kept count
    // from when they were made; one with neither date is left alone.
    const stale = this.sql
      .exec("SELECT id FROM users WHERE COALESCE(json_extract(data, '$.seenAt'), json_extract(data, '$.createdAt')) < ? LIMIT 200", cutoff(r.inactive))
      .toArray();
    let accounts = 0;
    for (const { id } of stale) {
      const u = this.user(id);
      if (!u || u.demo || this.isAdmin(u) || this.online(u.id)) continue;
      if (this.hasPlus?.(u)) continue; // still paying: kept until Plus ends
      this.deleteMe(u);
      accounts++;
    }

    const reports = this.sql.exec('DELETE FROM reports WHERE at < ?', cutoff(r.reports)).rowsWritten;
    const errors = this.sql.exec('DELETE FROM errors WHERE at < ?', cutoff(r.errors)).rowsWritten;
    const oldest = new Date(t);
    oldest.setUTCDate(1);
    oldest.setUTCMonth(oldest.getUTCMonth() - 12);
    const usage = this.sql.exec('DELETE FROM usage WHERE month < ?', monthKey(oldest)).rowsWritten;
    const bans = this.sql.exec('DELETE FROM banned WHERE at < ?', cutoff(r.bans)).rowsWritten;
    // Limits keyed by IP address last an hour at most; this clears them even when nobody is connected.
    this.sql.exec('DELETE FROM limits WHERE until < ?', t);
    return { accounts, reports, errors, usage, bans };
  },
};
