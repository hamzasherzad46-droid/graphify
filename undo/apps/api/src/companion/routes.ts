import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  CompanionMemoryInput,
  CompanionMessageInput,
  CompanionMessagesQuery,
  CompanionSettingsInput,
  MAX_COMPANION_MEMORIES,
  type CompanionMemoryDto,
  type CompanionMessagesPageDto,
  type CompanionSendResultDto,
  type CompanionSettingsDto,
  type CompanionStateDto,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction, type Queryable } from '../db';
import { badRequest, conflict, HttpError, notFound } from '../errors';
import { isUuid, parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { KEY_ID, seal, unseal } from './crypto';
import { crisisResources } from './crisis';
import {
  loadMemories,
  loadSettings,
  MESSAGE_COLUMNS,
  messageDto,
  replyLater,
  settingsDto,
  settleStale,
  STALE_PENDING_SECONDS,
  takeAllowance,
  usage,
  type CompanionDeps,
  type MessageRow,
} from './service';

/** Who runs the AI, named in the app's disclosure. */
export const COMPANION_PROVIDER = 'Anthropic';

const notAvailable = () => new HttpError(404, 'not_available', 'AI Best Friend isn’t switched on for this copy of UNDO.');
const notSetUp = () => conflict('not_set_up', 'Set up AI Best Friend first.');

export function registerCompanionRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter } = deps;
  const master = config.companion.encryptionKey;
  const zoneName = config.companion.timeZone === 'Europe/London' ? 'UK time' : config.companion.timeZone;

  /** The person, if AI Best Friend is on for this server. */
  function caller(req: FastifyRequest): { userId: string; cdeps: CompanionDeps } {
    if (!config.companion.enabled || !deps.companion) throw notAvailable();
    return { userId: authOf(req).userId, cdeps: { ...deps, companion: deps.companion } };
  }

  async function memoryOrThrow(db: Queryable, userId: string, id: string): Promise<CompanionMemoryDto> {
    if (!isUuid(id)) throw notFound();
    const { rows } = await db.query<{ id: string; ciphertext: Buffer; source: 'ai' | 'you'; created_at: Date; updated_at: Date }>(
      `select id, ciphertext, source, created_at, updated_at from companion_memories where id = $1 and user_id = $2`,
      [id, userId],
    );
    const r = rows[0];
    if (!r) throw notFound('That memory is gone.');
    return { id: r.id, text: unseal(master, userId, r.ciphertext), source: r.source, createdAt: r.created_at.toISOString(), updatedAt: r.updated_at.toISOString() };
  }

  app.get('/v1/companion', { preHandler: guards.onboarded }, async (req): Promise<CompanionStateDto> => {
    const { userId } = caller(req);
    const [settings, used, country] = await Promise.all([
      loadSettings(pool, userId),
      usage(pool, deps, userId),
      pool.query<{ country_code: string }>(`select country_code from profiles where user_id = $1`, [userId]),
    ]);
    return {
      settings: settings ? settingsDto(settings) : null,
      usage: used,
      resources: crisisResources(country.rows[0]?.country_code),
      provider: COMPANION_PROVIDER,
    };
  });

  app.put('/v1/companion/settings', { preHandler: guards.onboarded }, async (req): Promise<CompanionSettingsDto> => {
    const { userId } = caller(req);
    const input = parse(CompanionSettingsInput, req.body);
    await limiter.hit('companion-settings', userId, 60, 3600);
    return withTransaction(pool, async (db) => {
      const current = await loadSettings(db, userId, true);
      if (!current && input.understood !== true) {
        throw badRequest('validation_error', 'Check the highlighted fields.', {
          understood: 'Confirm that you understand AI Best Friend is an AI, not a person.',
        });
      }
      const { rows } = await db.query<Parameters<typeof settingsDto>[0]>(
        `insert into companion_settings (user_id, nickname, tone, humour, memory_enabled, disclosed_at)
         values ($1, $2, $3, $4, $5, now())
         on conflict (user_id) do update
           set nickname = excluded.nickname, tone = excluded.tone, humour = excluded.humour,
               memory_enabled = excluded.memory_enabled, updated_at = now()
         returning nickname, tone, humour, memory_enabled, created_at`,
        [userId, input.nickname, input.tone, input.humour, input.memoryEnabled],
      );
      // Turning memory off forgets everything it remembered.
      if (!input.memoryEnabled) await db.query(`delete from companion_memories where user_id = $1`, [userId]);
      return settingsDto(rows[0]!);
    });
  });

  app.get<{ Querystring: Record<string, unknown> }>('/v1/companion/messages', { preHandler: guards.onboarded }, async (req): Promise<CompanionMessagesPageDto> => {
    const { userId } = caller(req);
    const q = parse(CompanionMessagesQuery, req.query);
    await settleStale(pool, userId);
    const { rows } = await pool.query<MessageRow>(
      `select ${MESSAGE_COLUMNS} from companion_messages
        where user_id = $1
          and ($2::uuid is null or seq < (select seq from companion_messages where id = $2 and user_id = $1))
        order by seq desc limit $3`,
      [userId, q.before ?? null, q.limit + 1],
    );
    const page = rows.slice(0, q.limit).reverse();
    return { messages: page.map((r) => messageDto(master, userId, r)), hasMore: rows.length > q.limit };
  });

  app.post('/v1/companion/messages', { preHandler: guards.onboarded }, async (req, reply): Promise<CompanionSendResultDto> => {
    const { userId, cdeps } = caller(req);
    const input = parse(CompanionMessageInput, req.body);
    await limiter.hit('companion-minute', userId, 12, 60);
    await settleStale(pool, userId);

    const result = await withTransaction(pool, async (db) => {
      // Locks the person's settings row, so two sends at once go one after the other.
      if (!(await loadSettings(db, userId, true))) throw notSetUp();

      // The same send again (the app retried after a dropped connection): answer as before.
      const again = await db.query<MessageRow>(
        `select ${MESSAGE_COLUMNS} from companion_messages where user_id = $1 and client_id = $2`,
        [userId, input.clientId],
      );
      if (again.rows[0]) {
        const next = await db.query<MessageRow>(
          `select ${MESSAGE_COLUMNS} from companion_messages where user_id = $1 and seq > $2 and role = 'assistant' order by seq limit 1`,
          [userId, again.rows[0].seq],
        );
        return { message: again.rows[0], reply: next.rows[0] ?? null, fresh: false };
      }

      const busy = await db.query(
        `select 1 from companion_messages
          where user_id = $1 and status = 'pending' and created_at >= now() - make_interval(secs => $2)`,
        [userId, STALE_PENDING_SECONDS],
      );
      if (busy.rowCount) throw conflict('companion_busy', 'Wait for the reply to your last message first.');

      if (!(await takeAllowance(db, deps, userId))) {
        const u = await usage(db, deps, userId);
        throw new HttpError(429, 'companion_daily_limit', `You’ve used today’s ${u.limit} messages. You can chat again after midnight ${zoneName}.`);
      }

      const message = await db.query<MessageRow>(
        `insert into companion_messages (user_id, role, ciphertext, key_id, client_id) values ($1, 'user', $2, $3, $4)
         returning ${MESSAGE_COLUMNS}`,
        [userId, seal(master, userId, input.body), KEY_ID, input.clientId],
      );
      const pending = await db.query<MessageRow>(
        `insert into companion_messages (user_id, role, status, ciphertext, key_id) values ($1, 'assistant', 'pending', $2, $3)
         returning ${MESSAGE_COLUMNS}`,
        [userId, seal(master, userId, ''), KEY_ID],
      );
      return { message: message.rows[0]!, reply: pending.rows[0]!, fresh: true };
    });

    if (result.fresh && result.reply) replyLater(cdeps, req.log, userId, result.reply.id);
    reply.code(result.fresh ? 202 : 200);
    return {
      message: messageDto(master, userId, result.message),
      reply: result.reply ? messageDto(master, userId, result.reply) : null,
      usage: await usage(pool, deps, userId),
    };
  });

  // Tries again to write a reply that failed. Doesn't count towards the daily allowance again.
  app.post<{ Params: { id: string } }>('/v1/companion/messages/:id/retry', { preHandler: guards.onboarded }, async (req, reply) => {
    const { userId, cdeps } = caller(req);
    if (!isUuid(req.params.id)) throw notFound();
    await limiter.hit('companion-retry', userId, 20, 3600);
    await settleStale(pool, userId);
    const row = await withTransaction(pool, async (db) => {
      if (!(await loadSettings(db, userId, true))) throw notSetUp();
      const { rows } = await db.query<MessageRow>(
        `select ${MESSAGE_COLUMNS} from companion_messages where user_id = $1 order by seq desc limit 1`,
        [userId],
      );
      const last = rows[0];
      if (!last || last.id !== req.params.id || last.role !== 'assistant' || last.status !== 'failed') {
        throw conflict('cannot_retry', 'Only the last reply can be tried again, if it failed.');
      }
      const updated = await db.query<MessageRow>(
        `update companion_messages set status = 'pending', flags = '{}', created_at = now() where id = $1 returning ${MESSAGE_COLUMNS}`,
        [last.id],
      );
      return updated.rows[0]!;
    });
    replyLater(cdeps, req.log, userId, row.id);
    reply.code(202);
    return messageDto(master, userId, row);
  });

  app.delete('/v1/companion/messages', { preHandler: guards.onboarded }, async (req, reply) => {
    const { userId } = caller(req);
    await pool.query(`delete from companion_messages where user_id = $1`, [userId]);
    reply.code(204);
  });

  app.get('/v1/companion/memories', { preHandler: guards.onboarded }, async (req): Promise<CompanionMemoryDto[]> => {
    const { userId } = caller(req);
    return loadMemories(pool, master, userId);
  });

  app.post('/v1/companion/memories', { preHandler: guards.onboarded }, async (req, reply): Promise<CompanionMemoryDto> => {
    const { userId } = caller(req);
    const { text } = parse(CompanionMemoryInput, req.body);
    await limiter.hit('companion-memory', userId, 60, 3600);
    const id = await withTransaction(pool, async (db) => {
      const settings = await loadSettings(db, userId, true);
      if (!settings) throw notSetUp();
      if (!settings.memory_enabled) throw conflict('memory_off', 'Turn memory on first.');
      const count = await db.query<{ n: number }>(`select count(*)::int as n from companion_memories where user_id = $1`, [userId]);
      if (count.rows[0]!.n >= MAX_COMPANION_MEMORIES) {
        throw conflict('memory_full', `AI Best Friend remembers up to ${MAX_COMPANION_MEMORIES} things. Delete one to add another.`);
      }
      const { rows } = await db.query<{ id: string }>(
        `insert into companion_memories (user_id, ciphertext, key_id, source) values ($1, $2, $3, 'you') returning id`,
        [userId, seal(master, userId, text), KEY_ID],
      );
      return rows[0]!.id;
    });
    reply.code(201);
    return memoryOrThrow(pool, userId, id);
  });

  app.patch<{ Params: { id: string } }>('/v1/companion/memories/:id', { preHandler: guards.onboarded }, async (req): Promise<CompanionMemoryDto> => {
    const { userId } = caller(req);
    const { text } = parse(CompanionMemoryInput, req.body);
    await memoryOrThrow(pool, userId, req.params.id);
    await limiter.hit('companion-memory', userId, 60, 3600);
    await pool.query(
      `update companion_memories set ciphertext = $3, key_id = $4, source = 'you', updated_at = now() where id = $1 and user_id = $2`,
      [req.params.id, userId, seal(master, userId, text), KEY_ID],
    );
    return memoryOrThrow(pool, userId, req.params.id);
  });

  app.delete<{ Params: { id: string } }>('/v1/companion/memories/:id', { preHandler: guards.onboarded }, async (req, reply) => {
    const { userId } = caller(req);
    if (!isUuid(req.params.id)) throw notFound();
    const { rowCount } = await pool.query(`delete from companion_memories where id = $1 and user_id = $2`, [req.params.id, userId]);
    if (!rowCount) throw notFound('That memory is gone.');
    reply.code(204);
  });

  app.delete('/v1/companion/memories', { preHandler: guards.onboarded }, async (req, reply) => {
    const { userId } = caller(req);
    await pool.query(`delete from companion_memories where user_id = $1`, [userId]);
    reply.code(204);
  });

  // Start over: settings, chat and memories go. Today's count stays, so starting over doesn't
  // reset the daily allowance.
  app.delete('/v1/companion', { preHandler: guards.onboarded }, async (req, reply) => {
    const { userId } = caller(req);
    await withTransaction(pool, async (db) => {
      await db.query(`delete from companion_messages where user_id = $1`, [userId]);
      await db.query(`delete from companion_memories where user_id = $1`, [userId]);
      await db.query(`delete from companion_settings where user_id = $1`, [userId]);
    });
    reply.code(204);
  });
}

/** For the data export: everything AI Best Friend holds about a person, decrypted. */
export async function exportCompanion(db: Queryable, config: AppDeps['config'], userId: string) {
  const master = config.companion.encryptionKey;
  const settings = await loadSettings(db, userId);
  const { rows: messages } = await db.query<MessageRow>(
    `select ${MESSAGE_COLUMNS} from companion_messages where user_id = $1 order by seq`,
    [userId],
  );
  const { rows: usageRows } = await db.query(
    `select day::text, messages, tokens_in, tokens_out from companion_usage where user_id = $1 order by day`,
    [userId],
  );
  return {
    note: 'What you wrote to AI Best Friend, its replies and what it remembers are stored encrypted; they are shown here decrypted.',
    settings: settings ? settingsDto(settings) : null,
    messages: messages.map((m) => {
      const { id: _id, ...rest } = messageDto(master, userId, m);
      return rest;
    }),
    memories: (await loadMemories(db, master, userId)).map(({ id: _id, ...m }) => m),
    usage: usageRows,
  };
}
