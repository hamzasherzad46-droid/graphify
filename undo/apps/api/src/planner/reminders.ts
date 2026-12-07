import type { AppDeps } from '../context';
import { displayNameOf, notify, reminderNotice } from '../push/notify';

/** Reminders go out about this long before a confirmed plan starts. */
export const REMINDER_BEFORE_MS = 2 * 3600 * 1000;

/**
 * Sends each confirmed plan's reminder once, to both people, when it starts within two hours.
 * Each plan is claimed with an update first, so two servers never send the same reminder.
 * Returns how many plans were reminded about.
 */
export async function sendPlanReminders(deps: Pick<AppDeps, 'pool' | 'config' | 'push'>): Promise<number> {
  const { rows } = await deps.pool.query<{
    id: string;
    idea_title: string;
    starts_at: Date;
    user_low: string;
    user_high: string;
  }>(
    `update outings o set reminder_sent_at = now()
       from outing_options op, matches mt
      where op.id = o.chosen_option_id and mt.id = o.match_id
        and o.status = 'confirmed' and o.reminder_sent_at is null
        and op.starts_at > now() and op.starts_at <= now() + make_interval(secs => $1)
      returning o.id, op.title as idea_title, op.starts_at, mt.user_low, mt.user_high`,
    [REMINDER_BEFORE_MS / 1000],
  );
  for (const r of rows) {
    const lowName = await displayNameOf(deps, r.user_low);
    const highName = await displayNameOf(deps, r.user_high);
    await notify(deps, r.user_low, reminderNotice(r.id, r.idea_title, highName, r.starts_at));
    await notify(deps, r.user_high, reminderNotice(r.id, r.idea_title, lowName, r.starts_at));
  }
  return rows.length;
}

/**
 * Forgets windows that stopped reporting (a server restarted without closing its sockets), and the
 * notification addresses of devices that were signed out (they can never be sent to again).
 */
export async function clearStalePresence(deps: Pick<AppDeps, 'pool'>): Promise<void> {
  await deps.pool.query(`delete from realtime_presence where seen_at < now() - interval '10 minutes'`);
  await deps.pool.query(
    `delete from push_subscriptions ps using sessions s
      where s.id = ps.session_id and (s.revoked_at is not null or s.expires_at <= now())`,
  );
}

/** Checks for reminders every minute. */
export function startPlanReminderJob(
  deps: Pick<AppDeps, 'pool' | 'config' | 'push'>,
  log: { error: (obj: unknown, msg: string) => void },
): () => void {
  const run = () =>
    sendPlanReminders(deps)
      .then(() => clearStalePresence(deps))
      .catch((err) => log.error(err, 'Plan reminders failed'));
  const every = setInterval(run, 60_000);
  every.unref();
  return () => clearInterval(every);
}
