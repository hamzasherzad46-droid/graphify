import { randomUUID } from 'node:crypto';
import type { AppDeps } from '../context';
import type { Queryable } from '../db';
import { promptQuestion } from '@undo/shared';
import { audit } from '../audit';
import { promptsJson } from '../profiles/prompts';
import { songLine, songsJson } from '../profiles/soundtrack';
import { removeMatchBetween, type MatchRecord } from '../matching/routes';
import { sparkEvidence } from '../spark/routes';

/**
 * Blocks `blockedId` for `blockerId` and removes any match between them. The blocked person
 * is not told; to them it looks like an unmatch. Returns the removed match so callers can
 * notify both sides after commit.
 */
export async function blockUser(db: Queryable, blockerId: string, blockedId: string): Promise<MatchRecord | null> {
  await db.query(
    `insert into blocks (blocker_id, blocked_id) values ($1, $2) on conflict do nothing`,
    [blockerId, blockedId],
  );
  // Blocking also ends any connection or pending connection request between them.
  await db.query(
    `delete from connections where user_low = least($1::uuid, $2::uuid) and user_high = greatest($1::uuid, $2::uuid)`,
    [blockerId, blockedId],
  );
  const removed = await removeMatchBetween(db, blockerId, blockedId);
  // Intros between them, or made by one of them for the other, end; so do Right Now requests.
  await db.query(
    `update intros set closed_at = now()
      where matched_at is null and closed_at is null
        and ((user_low = least($1::uuid, $2::uuid) and user_high = greatest($1::uuid, $2::uuid))
          or (matchmaker_id = $1 and $2 in (user_low, user_high))
          or (matchmaker_id = $2 and $1 in (user_low, user_high)))`,
    [blockerId, blockedId],
  );
  await db.query(`delete from right_now_requests where (from_id = $1 and to_id = $2) or (from_id = $2 and to_id = $1)`, [blockerId, blockedId]);
  // Group plans: the blocked person leaves the blocker's plans, and the blocker leaves theirs.
  await db.query(
    `update group_plan_members gm set status = case when gp.host_id = $1 then 'removed' else 'left' end, decided_at = now()
       from group_plans gp
      where gp.id = gm.plan_id and gm.status in ('requested', 'approved')
        and ((gp.host_id = $1 and gm.user_id = $2) or (gp.host_id = $2 and gm.user_id = $1))`,
    [blockerId, blockedId],
  );
  await audit(db, { actorKind: 'user', actorId: blockerId, action: 'user.blocked', targetKind: 'user', targetId: blockedId });
  return removed;
}

export interface EvidenceSnapshot {
  displayName: string | null;
  bio: string | null;
  /** Their prompt answers, with the question as worded at the time. Missing on reports made before prompts. */
  prompts?: Array<{ question: string; answer: string }>;
  /** Their soundtrack as "Title by Artist". Missing on reports made before soundtracks. */
  songs?: string[];
  city: string | null;
  /** Copies of the reported person's photos, stored under evidence/<reportId>/. */
  photoKeys: string[];
}

export interface EvidenceMessage {
  id: string;
  senderId: string | null;
  body: string;
  createdAt: string;
  /** For a photo message: a copy of the photo under evidence/<reportId>/, whatever its moderation state. */
  imageKey?: string;
  /** For a voice message: a copy of the recording under evidence/<reportId>/. */
  audioKey?: string;
  /** A plan one of them started, or an idea one of them suggested (Planner Lite), written out as text. */
  plan?: boolean;
  /** A Spark answer (with its question), written out as text. */
  spark?: boolean;
}

/**
 * Copies what a moderator needs to review a report, before any block, unmatch or account
 * deletion removes the originals: the reported profile, their photos, the last 200
 * messages between the two people (with copies of any photos and voice messages sent in them),
 * and the plans they made together, in time order.
 */
export async function captureEvidence(
  db: Queryable,
  deps: AppDeps,
  reportId: string,
  reporterId: string,
  reportedId: string,
): Promise<{ snapshot: EvidenceSnapshot; messages: EvidenceMessage[] }> {
  const profile = await db.query<{ display_name: string; bio: string; city: string }>(
    `select display_name, bio, city from profiles where user_id = $1`,
    [reportedId],
  );
  const prompts = await db.query<{ prompts: Array<{ promptId: string; answer: string }>; songs: Array<{ title: string; artist: string }> }>(
    `select ${promptsJson('$1')} as prompts, ${songsJson('$1')} as songs`,
    [reportedId],
  );
  const photos = await db.query<{ id: string; storage_key: string }>(
    `select id, storage_key from photos where user_id = $1 order by position`,
    [reportedId],
  );
  const photoKeys: string[] = [];
  for (const ph of photos.rows) {
    const key = `evidence/${reportId}/${randomUUID()}.jpg`;
    await deps.storage.copy(ph.storage_key, key);
    photoKeys.push(key);
  }
  const messages = await db.query<{
    id: string;
    sender_id: string | null;
    body: string;
    created_at: Date;
    image_key: string | null;
    voice_key: string | null;
  }>(
    `select m.id::text as id, m.sender_id, m.body, m.created_at, mi.storage_key as image_key, mv.storage_key as voice_key
       from messages m
       left join message_images mi on mi.message_id = m.id
       left join message_voice mv on mv.message_id = m.id
       join conversations c on c.id = m.conversation_id
       join matches mt on mt.id = c.match_id
      where mt.user_low = least($1::uuid, $2::uuid) and mt.user_high = greatest($1::uuid, $2::uuid)
      order by m.id desc limit 200`,
    [reporterId, reportedId],
  );
  const copied: EvidenceMessage[] = [];
  for (const m of messages.rows.reverse()) {
    const item: EvidenceMessage = { id: m.id, senderId: m.sender_id, body: m.body, createdAt: m.created_at.toISOString() };
    if (m.image_key) {
      item.imageKey = `evidence/${reportId}/${randomUUID()}.jpg`;
      await deps.storage.copy(m.image_key, item.imageKey);
    }
    if (m.voice_key) {
      item.audioKey = `evidence/${reportId}/${randomUUID()}.wav`;
      await deps.storage.copy(m.voice_key, item.audioKey);
    }
    copied.push(item);
  }
  // Plans hold free text too (plan names, ideas and places), so they're kept with the messages.
  const plans = await db.query<{ id: string; sender_id: string | null; body: string; created_at: Date }>(
    `select 'plan-' || o.id as id, o.creator_id as sender_id, 'Started a plan: ' || o.title as body, o.created_at
       from outings o join matches mt on mt.id = o.match_id
      where mt.user_low = least($1::uuid, $2::uuid) and mt.user_high = greatest($1::uuid, $2::uuid)
     union all
     select 'idea-' || op.id, op.proposed_by,
            'Suggested: ' || op.title || coalesce(' · ' || op.place, '') || ' · ' ||
              to_char(op.starts_at at time zone 'UTC', 'Dy DD Mon YYYY HH24:MI') || ' UTC',
            op.created_at
       from outing_options op join outings o on o.id = op.outing_id join matches mt on mt.id = o.match_id
      where mt.user_low = least($1::uuid, $2::uuid) and mt.user_high = greatest($1::uuid, $2::uuid)
      order by 4 desc limit 100`,
    [reporterId, reportedId],
  );
  for (const pl of plans.rows) {
    copied.push({ id: pl.id, senderId: pl.sender_id, body: pl.body, createdAt: pl.created_at.toISOString(), plan: true });
  }
  // Spark answers both of them could see (questions both had answered).
  for (const sp of await sparkEvidence(db, reporterId, reportedId)) {
    copied.push({ ...sp, spark: true });
  }
  copied.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const p = profile.rows[0];
  return {
    snapshot: {
      displayName: p?.display_name ?? null,
      bio: p?.bio ?? null,
      // Every saved answer, even to a prompt no longer offered.
      prompts: (prompts.rows[0]?.prompts ?? []).map((x) => ({ question: promptQuestion(x.promptId) ?? x.promptId, answer: x.answer })),
      songs: (prompts.rows[0]?.songs ?? []).map(songLine),
      city: p?.city ?? null,
      photoKeys,
    },
    messages: copied,
  };
}
