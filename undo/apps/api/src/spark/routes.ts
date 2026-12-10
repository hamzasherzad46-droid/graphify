import type { FastifyInstance, FastifyBaseLogger } from 'fastify';
import {
  LINK_PATTERN,
  SPARK_MAX_ROUNDS,
  SPARK_ROUNDS_TO_FILL,
  SparkAnswerInput,
  sparkRoundPlan,
  type SparkAnswerDto,
  type SparkDto,
  type SparkKind,
  type SparkLevel,
  type SparkLock,
  type SparkRoundDto,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { withTransaction, type Queryable } from '../db';
import { badRequest, conflict, HttpError, notFound } from '../errors';
import { isUuid, parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { displayNameOf, notifyLater, type Notice } from '../push/notify';
import { AiError, type SparkDateOutput, type SparkQuestionOutput } from '../ai/model';
import { aiHttpError, clip, loadFacts } from '../ai/facts';

const notAvailable = () => new HttpError(404, 'not_available', 'Spark isn’t switched on for this copy of UNDO.');

const LOCK_MESSAGES: Record<SparkLock, string> = {
  voice_first_them: 'They use Voice First: Spark starts once they’ve replied to your voice note.',
  voice_first_you: 'You use Voice First: Spark starts once you’ve replied to them.',
  unavailable: 'This person can’t take part in Spark right now.',
};

interface Context {
  conversationId: string;
  matchId: string;
  userId: string;
  otherId: string;
  /** The two people in a fixed order (by id), so "person A" is always the same person. */
  pair: [string, string];
}

/** The caller's match for this conversation, or null if they're not in it. */
async function contextOf(db: Queryable, userId: string, conversationId: string): Promise<Context | null> {
  if (!isUuid(conversationId)) return null;
  const { rows } = await db.query<{ match_id: string; user_low: string; user_high: string }>(
    `select mt.id as match_id, mt.user_low, mt.user_high
       from conversations c join matches mt on mt.id = c.match_id
      where c.id = $1 and $2 in (mt.user_low, mt.user_high)`,
    [conversationId, userId],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    conversationId,
    matchId: r.match_id,
    userId,
    otherId: r.user_low === userId ? r.user_high : r.user_low,
    pair: [r.user_low, r.user_high],
  };
}

/**
 * Spark waits while Voice First applies in either direction (it would otherwise let text through
 * before the voice note), and when the other person's account isn't active.
 */
async function lockOf(db: Queryable, ctx: Context): Promise<SparkLock | null> {
  const { rows } = await db.query<{ id: string; status: string; voice: string; wrote: boolean }>(
    `select u.id, u.status, coalesce(ps.voice_messages, 'on') as voice,
            exists (select 1 from messages m where m.conversation_id = $3 and m.sender_id = u.id) as wrote
       from users u left join privacy_settings ps on ps.user_id = u.id
      where u.id in ($1, $2)`,
    [ctx.userId, ctx.otherId, ctx.conversationId],
  );
  const me = rows.find((r) => r.id === ctx.userId);
  const other = rows.find((r) => r.id === ctx.otherId);
  if (!other || other.status !== 'active') return 'unavailable';
  if (other.voice === 'voice_first' && !other.wrote) return 'voice_first_them';
  if (me && me.voice === 'voice_first' && !me.wrote) return 'voice_first_you';
  return null;
}

interface RoundRow {
  id: string;
  number: number;
  level: SparkLevel;
  kind: SparkKind;
  question: string;
  options: string[] | null;
  created_at: Date;
  revealed_at: Date | null;
}
interface AnswerRow {
  round_id: string;
  user_id: string;
  choice: 0 | 1 | null;
  body: string | null;
}

async function roundsOf(db: Queryable, matchId: string): Promise<{ rounds: RoundRow[]; answers: AnswerRow[] }> {
  const rounds = await db.query<RoundRow>(
    `select id, number, level, kind, question, options, created_at, revealed_at
       from spark_rounds where match_id = $1 order by number`,
    [matchId],
  );
  const answers = await db.query<AnswerRow>(
    `select a.round_id, a.user_id, a.choice, a.body
       from spark_answers a join spark_rounds r on r.id = a.round_id where r.match_id = $1`,
    [matchId],
  );
  return { rounds: rounds.rows, answers: answers.rows };
}

const answerDto = (a: AnswerRow | undefined): SparkAnswerDto | null => (a ? { choice: a.choice, text: a.body } : null);

/** "Mountains, because I like the quiet", for the AI and for report evidence. */
function answerText(round: Pick<RoundRow, 'kind' | 'options'>, a: AnswerRow | undefined): string {
  if (!a) return '(no answer)';
  const picked = round.kind === 'choice' && a.choice !== null && round.options ? round.options[a.choice] : null;
  if (picked && a.body) return `${picked}: ${a.body}`;
  return picked ?? a.body ?? '(no answer)';
}

async function sparkDto(db: Queryable, ctx: Context, lock: SparkLock | null, enabled: boolean): Promise<SparkDto> {
  const { rounds, answers } = await roundsOf(db, ctx.matchId);
  const idea = await db.query<{ title: string; idea: string; why: string; created_at: Date }>(
    `select title, idea, why, created_at from spark_date_ideas where match_id = $1`,
    [ctx.matchId],
  );
  const toDto = (r: RoundRow): SparkRoundDto => {
    const mine = answers.find((a) => a.round_id === r.id && a.user_id === ctx.userId);
    const theirs = answers.find((a) => a.round_id === r.id && a.user_id === ctx.otherId);
    return {
      id: r.id,
      number: r.number,
      level: r.level,
      kind: r.kind,
      question: r.question,
      options: r.options ? [r.options[0]!, r.options[1]!] : null,
      mine: answerDto(mine),
      // Their answer only once both are in.
      theirs: r.revealed_at ? answerDto(theirs) : null,
      theyAnswered: theirs !== undefined,
      revealedAt: r.revealed_at?.toISOString() ?? null,
      createdAt: r.created_at.toISOString(),
    };
  };
  const open = rounds.find((r) => !r.revealed_at);
  const revealed = rounds.filter((r) => r.revealed_at).reverse();
  const i = idea.rows[0];
  return {
    conversationId: ctx.conversationId,
    lock,
    progress: { done: revealed.length, target: SPARK_ROUNDS_TO_FILL },
    current: open ? toDto(open) : null,
    history: revealed.map(toDto),
    dateIdea: i ? { title: i.title, idea: i.idea, why: i.why, createdAt: i.created_at.toISOString() } : null,
    canAskNext: enabled && lock === null && !open && rounds.length < SPARK_MAX_ROUNDS,
    maxRounds: SPARK_MAX_ROUNDS,
  };
}

/** For report evidence: the Spark answers both people could see (revealed rounds only). */
export async function sparkEvidence(
  db: Queryable,
  reporterId: string,
  reportedId: string,
): Promise<Array<{ id: string; senderId: string; body: string; createdAt: string }>> {
  const m = await db.query<{ id: string }>(
    `select id from matches where user_low = least($1::uuid, $2::uuid) and user_high = greatest($1::uuid, $2::uuid)`,
    [reporterId, reportedId],
  );
  if (!m.rows[0]) return [];
  const { rounds, answers } = await roundsOf(db, m.rows[0].id);
  return rounds
    .filter((r) => r.revealed_at)
    .flatMap((r) =>
      answers
        .filter((a) => a.round_id === r.id)
        .map((a) => ({
          id: `spark-${r.id}-${a.user_id}`,
          senderId: a.user_id,
          body: `Spark answer to “${r.question}”: ${answerText(r, a)}`,
          createdAt: r.revealed_at!.toISOString(),
        })),
    );
}

/** For the data export: questions this person was asked and what they answered. */
export async function exportSpark(db: Queryable, userId: string): Promise<unknown> {
  const { rows } = await db.query(
    `select r.match_id, r.number, r.question, r.options, a.choice, a.body as answer, a.created_at, r.revealed_at
       from spark_answers a join spark_rounds r on r.id = a.round_id
      where a.user_id = $1 order by a.created_at`,
    [userId],
  );
  return rows;
}

function sparkNotice(conversationId: string, change: 'question' | 'answered' | 'revealed' | 'idea', otherName: string | null): Notice {
  const who = otherName ?? 'your match';
  const body = {
    question: `A new Spark question for you and ${who}.`,
    answered: `${otherName ?? 'Your match'} answered the Spark question. Answer to see theirs.`,
    revealed: `You’ve both answered. See what ${who} said.`,
    idea: `Spark has a first-date idea for you and ${who}.`,
  }[change];
  return {
    topic: 'messages',
    detailed: { title: 'Spark', body },
    discreet: { title: 'UNDO', body: 'There’s something new in Spark' },
    url: `/spark/${conversationId}`,
    tag: `spark-${conversationId}`,
  };
}

/** Checks a question the AI wrote; throws AiError('invalid') when it can't be used as it is. */
export function checkQuestion(out: SparkQuestionOutput, kind: SparkKind): { question: string; options: [string, string] | null } {
  const question = out.question.trim().replace(/\s+/g, ' ');
  if (!question || question.length > 200 || LINK_PATTERN.test(question)) throw new AiError('invalid', 'Unusable question.');
  if (kind === 'open') return { question, options: null };
  const a = out.optionA?.trim() ?? '';
  const b = out.optionB?.trim() ?? '';
  if (!a || !b || a.length > 60 || b.length > 60 || a.toLowerCase() === b.toLowerCase() || LINK_PATTERN.test(a + b)) {
    throw new AiError('invalid', 'Unusable options.');
  }
  return { question, options: [a, b] };
}

export function checkDateIdea(out: SparkDateOutput): SparkDateOutput {
  const all = `${out.title} ${out.idea} ${out.why}`;
  if (!out.title.trim() || !out.idea.trim() || !out.why.trim() || LINK_PATTERN.test(all)) {
    throw new AiError('invalid', 'Unusable date idea.');
  }
  return { title: clip(out.title, 120), idea: clip(out.idea, 600), why: clip(out.why, 400) };
}

/**
 * Runs `work` once per key at a time on this server, so two people opening Spark together don't
 * make two AI calls. Whoever joins a call already running gets `joined` (and its error, if any),
 * so only the request that did the work announces it.
 */
const inflight = new Map<string, Promise<unknown>>();
function once<T>(key: string, work: () => Promise<T>, joined: T): Promise<T> {
  const running = inflight.get(key);
  if (running) return running.then(() => joined);
  const p = work().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** Tries the AI once more when its answer didn't fit; other failures go straight through. */
async function withOneRetry<T>(log: FastifyBaseLogger, what: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof AiError && err.failure === 'invalid') {
      log.warn({ err: err.message }, `${what}: answer unusable; trying once more`);
      return work();
    }
    throw err;
  }
}

export function registerSparkRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter, pubsub } = deps;
  const enabled = () => config.ai.spark && deps.ai !== null;

  async function requireContext(userId: string, conversationId: string): Promise<Context> {
    const ctx = await contextOf(pool, userId, conversationId);
    if (!ctx) throw notFound('Conversation not found.');
    return ctx;
  }

  async function requireOpen(ctx: Context): Promise<void> {
    const lock = await lockOf(pool, ctx);
    if (lock) throw conflict('spark_paused', LOCK_MESSAGES[lock]);
  }

  async function publish(ctx: Context): Promise<void> {
    for (const id of ctx.pair) {
      await pubsub.publish(id, { kind: 'event', event: { type: 'spark.updated', conversationId: ctx.conversationId } });
    }
  }

  async function tell(ctx: Context, log: FastifyBaseLogger, change: Parameters<typeof sparkNotice>[1]): Promise<void> {
    const name = await displayNameOf(deps, ctx.userId);
    notifyLater(deps, log, ctx.otherId, sparkNotice(ctx.conversationId, change, name));
  }

  async function state(ctx: Context): Promise<SparkDto> {
    return sparkDto(pool, ctx, await lockOf(pool, ctx), enabled());
  }

  function aiFailure(err: unknown, log: FastifyBaseLogger): unknown {
    if (err instanceof AiError) log.warn({ failure: err.failure, err: err.message }, 'Spark AI call failed');
    if (err instanceof Error && err.name === 'TimeoutError') {
      return new HttpError(503, 'ai_unavailable', 'Spark took too long. Try again in a minute.');
    }
    return aiHttpError(err, 'Spark');
  }

  app.get<{ Params: { id: string } }>('/v1/conversations/:id/spark', { preHandler: guards.member }, async (req) => {
    if (!enabled()) throw notAvailable();
    return state(await requireContext(authOf(req).userId, req.params.id));
  });

  // Asks the next question (or returns the one already waiting). The app calls this when Spark is
  // opened with no question yet, and when someone taps "Next question".
  app.post<{ Params: { id: string } }>('/v1/conversations/:id/spark/next', { preHandler: guards.member }, async (req) => {
    if (!enabled() || !deps.ai) throw notAvailable();
    const ai = deps.ai;
    const ctx = await requireContext(authOf(req).userId, req.params.id);
    await requireOpen(ctx);
    const created = await once(`round:${ctx.matchId}`, async () => {
      const { rounds } = await roundsOf(pool, ctx.matchId);
      if (rounds.some((r) => !r.revealed_at)) return false;
      if (rounds.length >= SPARK_MAX_ROUNDS) throw conflict('spark_finished', 'That’s every Spark question for this match.');
      await limiter.hit('spark-question', ctx.matchId, SPARK_MAX_ROUNDS, 86_400);
      const number = rounds.length + 1;
      const plan = sparkRoundPlan(number);
      const [a, b] = await Promise.all([loadFacts(pool, ctx.pair[0]), loadFacts(pool, ctx.pair[1])]);
      if (!a || !b) throw conflict('spark_paused', LOCK_MESSAGES.unavailable);
      let q: { question: string; options: [string, string] | null };
      let model: string;
      try {
        const out = await withOneRetry(req.log, 'Spark question', async () => {
          const r = await ai.sparkQuestion(
            { round: number, level: plan.level, kind: plan.kind, people: [a.facts, b.facts], asked: rounds.map((x) => x.question) },
            AbortSignal.timeout(60_000),
          );
          return { r, checked: checkQuestion(r.value, plan.kind) };
        });
        q = out.checked;
        model = out.r.model;
        req.log.info({ model, tokensIn: out.r.tokensIn, tokensOut: out.r.tokensOut, round: number }, 'Spark question');
      } catch (err) {
        throw aiFailure(err, req.log);
      }
      const ins = await pool.query(
        `insert into spark_rounds (match_id, number, level, kind, question, options, model)
         values ($1, $2, $3, $4, $5, $6, $7) on conflict (match_id, number) do nothing`,
        [ctx.matchId, number, plan.level, plan.kind, q.question, q.options, model],
      );
      return (ins.rowCount ?? 0) > 0;
    }, false);
    if (created) {
      await publish(ctx);
      await tell(ctx, req.log, 'question');
    }
    return state(ctx);
  });

  app.post<{ Params: { id: string; roundId: string } }>(
    '/v1/conversations/:id/spark/rounds/:roundId/answer',
    { preHandler: guards.member },
    async (req) => {
      if (!enabled()) throw notAvailable();
      const ctx = await requireContext(authOf(req).userId, req.params.id);
      if (!isUuid(req.params.roundId)) throw notFound('That question isn’t here any more.');
      const input = parse(SparkAnswerInput, req.body);
      await limiter.hit('spark-answer', ctx.userId, 200, 86_400);
      await requireOpen(ctx);
      const revealed = await withTransaction(pool, async (db) => {
        const r = await db.query<{ kind: SparkKind; revealed_at: Date | null }>(
          `select kind, revealed_at from spark_rounds where id = $1 and match_id = $2 for update`,
          [req.params.roundId, ctx.matchId],
        );
        const round = r.rows[0];
        if (!round) throw notFound('That question isn’t here any more.');
        if (round.revealed_at) throw conflict('spark_revealed', 'You’ve both answered this one, so it can’t be changed.');
        if (round.kind === 'choice' && input.choice === null) {
          throw badRequest('validation_error', 'Pick one of the two options.', { choice: 'Pick one of the two options' });
        }
        if (round.kind === 'open' && (input.choice !== null || !input.text)) {
          throw badRequest('validation_error', 'Write your answer.', { text: 'Write your answer' });
        }
        await db.query(
          `insert into spark_answers (round_id, user_id, choice, body) values ($1, $2, $3, $4)
           on conflict (round_id, user_id) do update set choice = excluded.choice, body = excluded.body, updated_at = now()`,
          [req.params.roundId, ctx.userId, input.choice, input.text],
        );
        const both = await db.query<{ n: number }>(`select count(*)::int as n from spark_answers where round_id = $1`, [
          req.params.roundId,
        ]);
        if ((both.rows[0]?.n ?? 0) < 2) return false;
        await db.query(`update spark_rounds set revealed_at = now() where id = $1`, [req.params.roundId]);
        return true;
      });
      await publish(ctx);
      await tell(ctx, req.log, revealed ? 'revealed' : 'answered');
      return state(ctx);
    },
  );

  // A first-date idea once the chemistry bar is full; `again` asks for a different one.
  app.post<{ Params: { id: string }; Body: { again?: unknown } }>(
    '/v1/conversations/:id/spark/date-idea',
    { preHandler: guards.member },
    async (req) => {
      if (!enabled() || !deps.ai) throw notAvailable();
      const ai = deps.ai;
      const ctx = await requireContext(authOf(req).userId, req.params.id);
      const again = (req.body as { again?: unknown } | undefined)?.again === true;
      await requireOpen(ctx);
      const made = await once(`idea:${ctx.matchId}`, async () => {
        const existing = await pool.query(`select 1 from spark_date_ideas where match_id = $1`, [ctx.matchId]);
        if (existing.rows[0] && !again) return false;
        const { rounds, answers } = await roundsOf(pool, ctx.matchId);
        const revealed = rounds.filter((r) => r.revealed_at);
        if (revealed.length < SPARK_ROUNDS_TO_FILL) {
          throw conflict('spark_not_full', 'Answer a few more Spark questions together first.');
        }
        await limiter.hit('spark-date-idea', ctx.matchId, 5, 86_400);
        const [a, b] = await Promise.all([loadFacts(pool, ctx.pair[0]), loadFacts(pool, ctx.pair[1])]);
        if (!a || !b) throw conflict('spark_paused', LOCK_MESSAGES.unavailable);
        const pick = (r: RoundRow, userId: string) => answerText(r, answers.find((x) => x.round_id === r.id && x.user_id === userId));
        let idea: SparkDateOutput;
        let model: string;
        try {
          const out = await withOneRetry(req.log, 'Spark date idea', async () => {
            const r = await ai.sparkDateIdea(
              {
                people: [a.facts, b.facts],
                answers: revealed.map((r) => ({ question: r.question, a: pick(r, ctx.pair[0]), b: pick(r, ctx.pair[1]) })),
                areas: [...new Set([a.area, b.area])],
              },
              AbortSignal.timeout(60_000),
            );
            return { r, checked: checkDateIdea(r.value) };
          });
          idea = out.checked;
          model = out.r.model;
          req.log.info({ model, tokensIn: out.r.tokensIn, tokensOut: out.r.tokensOut }, 'Spark date idea');
        } catch (err) {
          throw aiFailure(err, req.log);
        }
        await pool.query(
          `insert into spark_date_ideas (match_id, title, idea, why, model) values ($1, $2, $3, $4, $5)
           on conflict (match_id) do update set title = excluded.title, idea = excluded.idea, why = excluded.why,
             model = excluded.model, created_at = now()`,
          [ctx.matchId, idea.title, idea.idea, idea.why, model],
        );
        return true;
      }, false);
      if (made) {
        await publish(ctx);
        await tell(ctx, req.log, 'idea');
      }
      return state(ctx);
    },
  );
}
