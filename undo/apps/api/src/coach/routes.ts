import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import {
  COACH_BIO_MAX,
  COACH_DAILY_REVIEWS,
  CoachInput,
  LINK_PATTERN,
  OFFERED_PROMPTS,
  PROMPT_ANSWER_MAX,
  promptQuestion,
  type CoachReviewDto,
  type CoachStateDto,
  type PhotoIssue,
} from '@undo/shared';
import type { AppDeps } from '../context';
import type { Queryable } from '../db';
import { conflict, HttpError } from '../errors';
import { parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { signMediaUrl } from '../media/signing';
import { AiError, type CoachOutput } from '../ai/model';
import { aiHttpError, clip, loadFacts } from '../ai/facts';

/** What's stored for a review: the AI's answer after the app's own checks, numbered by photo. */
export type CoachResult = CoachOutput;

const notAvailable = () => new HttpError(404, 'not_available', 'Profile Coach isn’t switched on for this copy of UNDO.');

/** Longest side of a photo sent to the AI: plenty to judge lighting and framing, and fewer tokens. */
const AI_PHOTO_SIDE = 1024;

/**
 * Checks the AI's review against the app's rules, repairing what can be repaired (an incomplete
 * order, an over-long sentence, an unusable bio or prompt is dropped) and throwing when the review
 * can't be used (photos missing, no usable bio).
 */
export function checkCoachOutput(out: CoachOutput, photoCount: number, offered: ReadonlySet<string>): CoachResult {
  const byNumber = new Map<number, CoachOutput['photos'][number]>();
  for (const p of out.photos) {
    if (Number.isInteger(p.photo) && p.photo >= 1 && p.photo <= photoCount && !byNumber.has(p.photo)) byNumber.set(p.photo, p);
  }
  if (byNumber.size !== photoCount) throw new AiError('invalid', `The review covered ${byNumber.size} of ${photoCount} photos.`);
  const photos = [...byNumber.keys()]
    .sort((a, b) => a - b)
    .map((n) => {
      const p = byNumber.get(n)!;
      return {
        photo: n,
        score: Math.min(10, Math.max(1, Math.round(p.score))),
        strengths: clip(p.strengths, 400),
        improvements: clip(p.improvements, 400),
        issues: [...new Set(p.issues)] as PhotoIssue[],
      };
    });
  const order: number[] = [];
  for (const n of out.order) if (Number.isInteger(n) && n >= 1 && n <= photoCount && !order.includes(n)) order.push(n);
  for (let n = 1; n <= photoCount; n++) if (!order.includes(n)) order.push(n);

  const bios = out.bios
    .map((b) => b.trim())
    .filter((b) => b.length > 0 && b.length <= 500 && !LINK_PATTERN.test(b))
    .map((b) => (b.length > COACH_BIO_MAX + 60 ? clip(b, COACH_BIO_MAX + 60) : b))
    .slice(0, 3);
  if (!bios.length) throw new AiError('invalid', 'No usable bio options.');

  const seen = new Set<string>();
  const prompts = out.prompts
    .map((p) => ({ promptId: p.promptId, answer: p.answer.trim(), tip: clip(p.tip, 200) }))
    .filter((p) => {
      if (!offered.has(p.promptId) || seen.has(p.promptId)) return false;
      if (!p.answer || p.answer.length > PROMPT_ANSWER_MAX || LINK_PATTERN.test(p.answer)) return false;
      seen.add(p.promptId);
      return true;
    })
    .slice(0, 5);

  return {
    summary: clip(out.summary, 600),
    photos,
    order,
    orderReason: clip(out.orderReason, 400),
    variety: clip(out.variety, 400),
    bios,
    prompts,
  };
}

interface ReviewRow {
  about: string;
  photo_ids: string[];
  result: CoachResult;
  model: string;
  created_at: Date;
}

/** Shapes a stored review for the app, against the photos and prompts on the profile now. */
async function reviewDto(db: Queryable, deps: AppDeps, userId: string, row: ReviewRow): Promise<CoachReviewDto> {
  const current = await db.query<{ id: string; thumb_key: string }>(
    `select id, thumb_key from photos where user_id = $1 and moderation_status <> 'rejected' order by position`,
    [userId],
  );
  const answers = await db.query<{ prompt_id: string; answer: string }>(
    `select prompt_id, answer from profile_prompts where user_id = $1`,
    [userId],
  );
  const thumbs = new Map(current.rows.map((p) => [p.id, p.thumb_key]));
  const saved = new Map(answers.rows.map((a) => [a.prompt_id, a.answer]));
  const idOf = (n: number) => row.photo_ids[n - 1];
  const photos = row.result.photos.flatMap((p) => {
    const id = idOf(p.photo);
    const thumb = id ? thumbs.get(id) : undefined;
    if (!id || !thumb) return [];
    return [
      {
        photoId: id,
        thumbUrl: signMediaUrl(deps.config.publicApiUrl, deps.config.appSecret, thumb),
        score: p.score,
        strengths: p.strengths,
        improvements: p.improvements,
        issues: p.issues,
      },
    ];
  });
  const suggestedOrder = row.result.order.flatMap((n) => {
    const id = idOf(n);
    return id && thumbs.has(id) ? [id] : [];
  });
  const currentIds = current.rows.map((p) => p.id);
  const photosChanged =
    currentIds.length !== row.photo_ids.length || currentIds.some((id) => !row.photo_ids.includes(id));
  return {
    createdAt: row.created_at.toISOString(),
    about: row.about,
    summary: row.result.summary,
    photos,
    suggestedOrder,
    orderReason: row.result.orderReason,
    variety: row.result.variety,
    bios: row.result.bios,
    prompts: row.result.prompts.flatMap((p) => {
      const question = promptQuestion(p.promptId);
      return question ? [{ promptId: p.promptId, question, answer: p.answer, tip: p.tip, current: saved.get(p.promptId) ?? null }] : [];
    }),
    photosChanged,
    orderApplied: !photosChanged && suggestedOrder.length === currentIds.length && suggestedOrder.every((id, i) => currentIds[i] === id),
    model: row.model,
  };
}

/** For the data export: the latest review, as stored. */
export async function exportCoach(db: Queryable, userId: string): Promise<unknown> {
  const { rows } = await db.query<ReviewRow>(
    `select about, photo_ids, result, model, created_at from profile_coach_reviews where user_id = $1`,
    [userId],
  );
  return rows[0] ?? null;
}

export function registerCoachRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter, storage } = deps;
  const enabled = () => config.ai.coach && deps.ai !== null;

  async function load(userId: string): Promise<CoachStateDto> {
    const { rows } = await pool.query<ReviewRow>(
      `select about, photo_ids, result, model, created_at from profile_coach_reviews where user_id = $1`,
      [userId],
    );
    return { review: rows[0] ? await reviewDto(pool, deps, userId, rows[0]) : null };
  }

  app.get('/v1/me/coach', { preHandler: guards.member }, async (req): Promise<CoachStateDto> => {
    if (!enabled()) throw notAvailable();
    return load(authOf(req).userId);
  });

  app.post('/v1/me/coach', { preHandler: guards.member }, async (req): Promise<CoachStateDto> => {
    if (!enabled() || !deps.ai) throw notAvailable();
    const auth = authOf(req);
    const { about } = parse(CoachInput, req.body);
    const loaded = await loadFacts(pool, auth.userId);
    if (!loaded) throw conflict('profile_required', 'Create your profile first.');
    const photoRows = await pool.query<{ id: string; storage_key: string }>(
      `select id, storage_key from photos where user_id = $1 and moderation_status <> 'rejected' order by position`,
      [auth.userId],
    );
    if (!photoRows.rows.length) throw conflict('photos_required', 'Add at least one photo first.');
    // Counted only once the review can actually run.
    await limiter.hit('coach', auth.userId, COACH_DAILY_REVIEWS, 86_400);

    const photos: Buffer[] = [];
    for (const p of photoRows.rows) {
      const data = await storage.get(p.storage_key);
      if (!data) throw new HttpError(500, 'photo_missing', 'One of your photos couldn’t be read. Try again.');
      photos.push(
        await sharp(data)
          .resize({ width: AI_PHOTO_SIDE, height: AI_PHOTO_SIDE, fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 80 })
          .toBuffer(),
      );
    }
    const offered = OFFERED_PROMPTS.map((p) => ({ promptId: p.id, question: p.text }));
    const offeredIds = new Set(offered.map((o) => o.promptId));
    const request = { about, profile: loaded.facts, photos, answered: loaded.prompts, offered };

    let result: CoachResult | null = null;
    let model = '';
    for (let attempt = 1; !result; attempt++) {
      try {
        const out = await deps.ai.coachProfile(request, AbortSignal.timeout(170_000));
        result = checkCoachOutput(out.value, photos.length, offeredIds);
        model = out.model;
        req.log.info({ model: out.model, tokensIn: out.tokensIn, tokensOut: out.tokensOut, photos: photos.length }, 'Profile Coach review');
      } catch (err) {
        // One more go when the answer didn't fit; other failures are reported straight away.
        if (err instanceof AiError && err.failure === 'invalid' && attempt < 2) {
          req.log.warn({ err: err.message }, 'Profile Coach answer unusable; trying once more');
          continue;
        }
        if (err instanceof AiError) req.log.warn({ failure: err.failure, err: err.message }, 'Profile Coach failed');
        if (err instanceof Error && err.name === 'TimeoutError') {
          throw new HttpError(503, 'ai_unavailable', 'Profile Coach took too long. Try again in a minute.');
        }
        throw aiHttpError(err, 'Profile Coach');
      }
    }
    await pool.query(
      `insert into profile_coach_reviews (user_id, about, photo_ids, result, model)
       values ($1, $2, $3::uuid[], $4::jsonb, $5)
       on conflict (user_id) do update set about = excluded.about, photo_ids = excluded.photo_ids,
         result = excluded.result, model = excluded.model, created_at = now()`,
      [auth.userId, about, photoRows.rows.map((p) => p.id), JSON.stringify(result), model],
    );
    return load(auth.userId);
  });

  app.delete('/v1/me/coach', { preHandler: guards.member }, async (req, reply) => {
    await pool.query(`delete from profile_coach_reviews where user_id = $1`, [authOf(req).userId]);
    reply.code(204);
    return null;
  });
}
