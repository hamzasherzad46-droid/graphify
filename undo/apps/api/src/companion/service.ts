import {
  MAX_COMPANION_MEMORIES,
  type CompanionFlag,
  type CompanionMemoryDto,
  type CompanionMessageDto,
  type CompanionSettingsDto,
  type CompanionTone,
  type CompanionUsageDto,
} from '@undo/shared';
import type { AppDeps } from '../context';
import type { Queryable } from '../db';
import { inBackground } from '../push/notify';
import { KEY_ID, seal, unseal } from './crypto';
import { hasCrisisSignals } from './crisis';
import type { ChatTurn, CompanionModel } from './model';
import { breakInstruction, crisisInstruction, DECLINED_REPLY, systemPrompt } from './prompt';

export type CompanionDeps = Pick<AppDeps, 'pool' | 'config' | 'pubsub'> & { companion: CompanionModel };
type Log = { error: (obj: unknown, msg: string) => void };

/** Earlier messages sent with each request (about 20 exchanges). */
const HISTORY_MESSAGES = 40;
/** A reply that takes longer than this is stopped and marked failed. */
const REPLY_TIMEOUT_MS = 60_000;
/** How long the second crisis check may take before the reply goes ahead without it. */
const CRISIS_CHECK_TIMEOUT_MS = 8_000;
/** A reply still 'pending' after this long was cut off (a restart, say) and counts as failed. */
export const STALE_PENDING_SECONDS = 120;
/** How often the text so far is sent to the app while a reply is written. */
const DELTA_INTERVAL_MS = 100;
/** A chat with no gap longer than this counts as one sitting... */
const SITTING_GAP_MS = 30 * 60_000;
/** ...and one this long gets a gentle suggestion to take a break (at most once in this time). */
const BREAK_AFTER_MS = 3 * 3600_000;
/** Memories are noted after every this many messages from the person. */
const MEMORY_EVERY = 6;
const MEMORY_MAX_CHARS = 200;


export interface SettingsRow {
  nickname: string;
  tone: CompanionTone;
  humour: number;
  memory_enabled: boolean;
  created_at: Date;
}

export interface MessageRow {
  id: string;
  seq: string;
  role: 'user' | 'assistant';
  status: 'pending' | 'complete' | 'failed';
  ciphertext: Buffer;
  flags: CompanionFlag[];
  created_at: Date;
}

export const MESSAGE_COLUMNS = 'id, seq, role, status, ciphertext, flags, created_at';

export function settingsDto(r: SettingsRow): CompanionSettingsDto {
  return { nickname: r.nickname, tone: r.tone, humour: r.humour, memoryEnabled: r.memory_enabled, createdAt: r.created_at.toISOString() };
}

export function messageDto(master: Buffer, userId: string, r: MessageRow): CompanionMessageDto {
  return {
    id: r.id,
    role: r.role,
    body: r.status === 'complete' ? unseal(master, userId, r.ciphertext) : '',
    status: r.status,
    flags: r.flags,
    createdAt: r.created_at.toISOString(),
  };
}

export async function loadSettings(db: Queryable, userId: string, lock = false): Promise<SettingsRow | null> {
  const { rows } = await db.query<SettingsRow>(
    `select nickname, tone, humour, memory_enabled, created_at from companion_settings where user_id = $1${lock ? ' for update' : ''}`,
    [userId],
  );
  return rows[0] ?? null;
}

/** Replies cut off part way (the server restarted, say) are marked failed so they can be tried again. */
export async function settleStale(db: Queryable, userId: string): Promise<void> {
  await db.query(
    `update companion_messages set status = 'failed'
      where user_id = $1 and status = 'pending' and created_at < now() - make_interval(secs => $2)`,
    [userId, STALE_PENDING_SECONDS],
  );
}

/** Messages the person has sent today (the day ends at midnight in the configured time zone). */
export async function usage(db: Queryable, deps: Pick<AppDeps, 'config'>, userId: string): Promise<CompanionUsageDto> {
  const { dailyMessages, timeZone } = deps.config.companion;
  const { rows } = await db.query<{ used: number; resets_at: Date }>(
    `select coalesce(u.messages, 0)::int as used,
            ((date_trunc('day', now() at time zone $2) + interval '1 day') at time zone $2) as resets_at
       from (select 1) one
       left join companion_usage u on u.user_id = $1 and u.day = (now() at time zone $2)::date`,
    [userId, timeZone],
  );
  const used = rows[0]!.used;
  return { used, limit: dailyMessages, left: Math.max(0, dailyMessages - used), resetsAt: rows[0]!.resets_at.toISOString() };
}

/** Counts one message towards today's allowance, or returns false if it's used up. */
export async function takeAllowance(db: Queryable, deps: Pick<AppDeps, 'config'>, userId: string): Promise<boolean> {
  const { dailyMessages, timeZone } = deps.config.companion;
  const { rowCount } = await db.query(
    `insert into companion_usage (user_id, day, messages) values ($1, (now() at time zone $2)::date, 1)
     on conflict (user_id, day) do update set messages = companion_usage.messages + 1
      where companion_usage.messages < $3`,
    [userId, timeZone, dailyMessages],
  );
  return rowCount === 1;
}

export async function loadMemories(db: Queryable, master: Buffer, userId: string): Promise<CompanionMemoryDto[]> {
  const { rows } = await db.query<{ id: string; ciphertext: Buffer; source: 'ai' | 'you'; created_at: Date; updated_at: Date }>(
    `select id, ciphertext, source, created_at, updated_at from companion_memories where user_id = $1 order by created_at, id`,
    [userId],
  );
  return rows.map((r) => ({
    id: r.id,
    text: unseal(master, userId, r.ciphertext),
    source: r.source,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  }));
}

/**
 * The conversation as the model takes it: starting with the person, alternating, and ending with
 * their newest message. Messages next to each other from the same side (a reply failed in
 * between, say) are joined.
 */
export function toTurns(messages: Array<{ role: 'user' | 'assistant'; text: string }>): ChatTurn[] {
  const turns: ChatTurn[] = [];
  for (const m of messages) {
    if (!m.text) continue;
    if (!turns.length && m.role === 'assistant') continue;
    const last = turns[turns.length - 1];
    if (last && last.role === m.role) last.text = `${last.text}\n\n${m.text}`;
    else turns.push({ role: m.role, text: m.text });
  }
  while (turns.length && turns[turns.length - 1]!.role === 'assistant') turns.pop();
  return turns;
}

/**
 * Whether the person has been chatting for a long sitting (no gap over 30 minutes) and hasn't
 * been reminded to take a break during the last three hours. `times` is newest first.
 */
export function breakDue(times: Array<{ at: Date; reminded: boolean }>, now = Date.now()): boolean {
  if (!times.length) return false;
  if (times.some((t) => t.reminded && t.at.getTime() > now - BREAK_AFTER_MS)) return false;
  let start = times[0]!.at.getTime();
  if (now - start > SITTING_GAP_MS) return false;
  for (const t of times.slice(1)) {
    const at = t.at.getTime();
    if (start - at > SITTING_GAP_MS) break;
    start = at;
  }
  return now - start >= BREAK_AFTER_MS;
}

const running = new Set<AbortController>();

/** Stops replies being written (at shutdown); they are saved as failed so they can be tried again. */
export function abortCompanionReplies(): void {
  for (const c of running) c.abort();
}

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

/** Writes the reply in the background; the app gets it over the realtime connection. */
export function replyLater(deps: CompanionDeps, log: Log, userId: string, replyId: string): void {
  inBackground(() => writeReply(deps, log, userId, replyId), log, 'AI Best Friend reply failed');
}

export async function writeReply(deps: CompanionDeps, log: Log, userId: string, replyId: string): Promise<void> {
  const { pool, config, pubsub, companion } = deps;
  const master = config.companion.encryptionKey;
  const controller = new AbortController();
  running.add(controller);
  const timer = setTimeout(() => controller.abort(), REPLY_TIMEOUT_MS);

  const publish = (message: CompanionMessageDto) =>
    pubsub.publish(userId, { kind: 'event', event: { type: 'companion.reply', message } }).catch(() => undefined);

  async function finish(status: 'complete' | 'failed', text: string, flags: CompanionFlag[], extra?: { model: string; tokensIn: number; tokensOut: number }) {
    const { rows } = await pool.query<MessageRow>(
      `update companion_messages
          set status = $3, ciphertext = $4, flags = $5, model = $6, tokens_in = $7, tokens_out = $8
        where id = $1 and user_id = $2 and status = 'pending'
        returning ${MESSAGE_COLUMNS}`,
      [replyId, userId, status, seal(master, userId, text), flags, extra?.model ?? null, extra?.tokensIn ?? null, extra?.tokensOut ?? null],
    );
    // Gone (the chat was cleared while it was written) or already settled.
    if (!rows[0]) return null;
    if (extra) {
      await pool.query(
        `insert into companion_usage (user_id, day, tokens_in, tokens_out) values ($1, (now() at time zone $2)::date, $3, $4)
         on conflict (user_id, day) do update
           set tokens_in = companion_usage.tokens_in + excluded.tokens_in, tokens_out = companion_usage.tokens_out + excluded.tokens_out`,
        [userId, config.companion.timeZone, extra.tokensIn, extra.tokensOut],
      );
    }
    await publish(messageDto(master, userId, rows[0]));
    return rows[0];
  }

  try {
    const settings = await loadSettings(pool, userId);
    const reply = await pool.query<{ seq: string }>(
      `select seq from companion_messages where id = $1 and user_id = $2 and status = 'pending'`,
      [replyId, userId],
    );
    if (!settings || !reply.rows[0]) return;

    const [{ rows: earlier }, { rows: times }, { rows: who }, memories] = await Promise.all([
      pool.query<MessageRow>(
        `select ${MESSAGE_COLUMNS} from companion_messages
          where user_id = $1 and seq < $2 and status = 'complete'
          order by seq desc limit $3`,
        [userId, reply.rows[0].seq, HISTORY_MESSAGES],
      ),
      pool.query<{ created_at: Date; flags: string[] }>(
        `select created_at, flags from companion_messages
          where user_id = $1 and status <> 'failed' and created_at > now() - interval '12 hours'
          order by seq desc`,
        [userId],
      ),
      pool.query<{ display_name: string }>(`select display_name from profiles where user_id = $1`, [userId]),
      settings.memory_enabled ? loadMemories(pool, master, userId) : Promise.resolve([]),
    ]);
    const turns = toTurns(earlier.reverse().map((m) => ({ role: m.role, text: unseal(master, userId, m.ciphertext) })));
    const newest = turns[turns.length - 1];
    if (!newest) {
      await finish('failed', '', []);
      return;
    }
    const name = who[0]?.display_name ?? 'them';

    // A word list first (fast and predictable), then a second opinion from a model for what words miss.
    let crisis = hasCrisisSignals(newest.text);
    if (!crisis) {
      crisis = await withTimeout(companion.checkCrisis(turns.slice(-6), controller.signal), CRISIS_CHECK_TIMEOUT_MS, false);
    }
    const takeBreak = !crisis && breakDue(times.map((t) => ({ at: t.created_at, reminded: t.flags.includes('break_reminder') })));
    const extra = [crisis ? crisisInstruction(name) : null, takeBreak ? breakInstruction(name) : null].filter(Boolean).join('\n\n');

    let text = '';
    let lastSent = 0;
    let pendingDelta: NodeJS.Timeout | null = null;
    const sendDelta = () => {
      pendingDelta = null;
      lastSent = Date.now();
      void pubsub.publish(userId, { kind: 'event', event: { type: 'companion.delta', replyId, text } }).catch(() => undefined);
    };
    const result = await companion.reply(
      {
        system: systemPrompt({ nickname: settings.nickname, tone: settings.tone, humour: settings.humour, name, memories: memories.map((m) => m.text) }),
        extra: extra || null,
        history: turns,
        signal: controller.signal,
      },
      (delta) => {
        text += delta;
        if (pendingDelta) return;
        const wait = DELTA_INTERVAL_MS - (Date.now() - lastSent);
        if (wait <= 0) sendDelta();
        else pendingDelta = setTimeout(sendDelta, wait);
      },
    );
    if (pendingDelta) clearTimeout(pendingDelta);

    const flags: CompanionFlag[] = [];
    if (crisis) flags.push('crisis');
    if (takeBreak) flags.push('break_reminder');
    let body = result.text.trim();
    if (result.refused) {
      flags.push('refused');
      body = DECLINED_REPLY;
    }
    if (!body) throw new Error('empty reply');
    const saved = await finish('complete', body, flags, { model: result.model, tokensIn: result.tokensIn, tokensOut: result.tokensOut });

    // Noting memories never touches what was said in a crisis.
    if (saved && settings.memory_enabled && !crisis) {
      const { rows: count } = await pool.query<{ n: number }>(
        `select count(*)::int as n from companion_messages where user_id = $1 and role = 'user'`,
        [userId],
      );
      if (count[0]!.n % MEMORY_EVERY === 0) {
        const recent: ChatTurn[] = [...turns, { role: 'assistant', text: body }];
        inBackground(() => noteMemories(deps, userId, recent.slice(-12)), log, 'AI Best Friend memory failed');
      }
    }
  } catch (err) {
    // No message content in logs.
    log.error({ err: err instanceof Error ? { name: err.name, message: err.message } : 'unknown' }, 'AI Best Friend reply failed');
    await finish('failed', '', []).catch(() => undefined);
  } finally {
    clearTimeout(timer);
    running.delete(controller);
  }
}

/** Adds up to three new memories from the recent conversation (never past the limit). */
export async function noteMemories(deps: CompanionDeps, userId: string, recent: ChatTurn[]): Promise<number> {
  const { pool, config, companion } = deps;
  const master = config.companion.encryptionKey;
  const existing = await loadMemories(pool, master, userId);
  const room = MAX_COMPANION_MEMORIES - existing.length;
  if (room <= 0) return 0;
  const found = await companion.extractMemories(
    existing.map((m) => m.text),
    recent,
  );
  const seen = new Set(existing.map((m) => m.text.trim().toLowerCase()));
  const fresh: string[] = [];
  for (const raw of found.slice(0, 3)) {
    const text = raw.replace(/\s+/g, ' ').trim().slice(0, MEMORY_MAX_CHARS);
    if (!text || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    fresh.push(text);
  }
  const toAdd = fresh.slice(0, room);
  // Memory may have been switched off while this ran.
  const { rows } = await pool.query<{ memory_enabled: boolean }>(`select memory_enabled from companion_settings where user_id = $1`, [userId]);
  if (!rows[0]?.memory_enabled) return 0;
  for (const text of toAdd) {
    await pool.query(`insert into companion_memories (user_id, ciphertext, key_id, source) values ($1, $2, $3, 'ai')`, [
      userId,
      seal(master, userId, text),
      KEY_ID,
    ]);
  }
  return toAdd.length;
}
