import type { AppDeps } from './context';
import { pruneExternalCache } from './places/cache';
import { pruneEventCache } from './irl/ticketmaster';
import { retryPendingVenues } from './meetups/service';
import { DECLINE_REMEMBERED_DAYS } from './matchmaker/routes';
import { sendMissedCheckIns } from './safety/checkins';

/**
 * Housekeeping for meeting in person, run every minute: emails trusted contacts about missed
 * check-ins, retries venue searches that failed, and deletes what has run its course (Right Now
 * after it ends, blind date windows that can no longer fit a date, events after they happen,
 * group plans a week after they happen, expired safety links after a week, unanswered intros a
 * month after they expire (an intro someone said no to is kept until DECLINE_REMEMBERED_DAYS after
 * it was made, so they aren't asked again), old cached answers).
 */
export async function runMeetJobs(
  deps: Pick<AppDeps, 'pool' | 'config' | 'mailer' | 'push' | 'pubsub' | 'places'>,
  log: { error: (obj: unknown, msg: string) => void; warn: (obj: unknown, msg: string) => void },
  opts: { prune: boolean },
): Promise<void> {
  await sendMissedCheckIns(deps, log);
  await retryPendingVenues(deps, log);
  const { pool } = deps;
  await pool.query(`delete from right_now where ends_at <= now()`);
  await pool.query(`delete from right_now_requests where expires_at <= now() - interval '1 hour'`);
  const ended = await pool.query<{ user_id: string }>(
    `delete from blind_pool where window_end < now() + interval '2 hours' returning user_id`,
  );
  for (const r of ended.rows) await deps.pubsub.publish(r.user_id, { kind: 'event', event: { type: 'blind.changed' } });
  if (opts.prune) {
    await pool.query(`delete from event_going where starts_on < current_date - 1`);
    await pool.query(`delete from group_plans where starts_at < now() - interval '7 days'`);
    await pool.query(`delete from safety_checkins where expires_at < now() - interval '7 days'`);
    await pool.query(
      `delete from intros
        where matched_at is null and expires_at < now() - interval '30 days'
          and (created_at < now() - make_interval(days => $1)
               or (low_answer is distinct from 'declined' and high_answer is distinct from 'declined'))`,
      [DECLINE_REMEMBERED_DAYS],
    );
    await pruneEventCache(pool);
    await pruneExternalCache(pool);
  }
}

export function startMeetJobs(
  deps: Pick<AppDeps, 'pool' | 'config' | 'mailer' | 'push' | 'pubsub' | 'places'>,
  log: { error: (obj: unknown, msg: string) => void; warn: (obj: unknown, msg: string) => void },
): () => void {
  let runs = 0;
  // A slow outside service can make a run take longer than a minute: never start two at once.
  let running = false;
  const run = () => {
    if (running) return;
    running = true;
    runs += 1;
    runMeetJobs(deps, log, { prune: runs % 60 === 1 })
      .catch((err) => log.error(err, 'Meet jobs failed'))
      .finally(() => {
        running = false;
      });
  };
  const every = setInterval(run, 60_000);
  every.unref();
  return () => clearInterval(every);
}
