/**
 * The Hub's AI part: who may use UniCircle AI, how much of this month's allowance is left, and the
 * AI routes. Usage is counted here on the server before anything runs, and given back if the AI
 * fails, so the app can't skip a limit and a failed try costs nothing.
 *
 *   GET  /api/plan                 your plan, its allowances and this month's usage
 *   POST /api/ai/:task             summarise | flashcards | quiz | ask | assignment | revisionPlan |
 *                                  revisionPack | mock | mark   -> the result, plus { quota } (your plan and usage)
 *   POST /api/ai/transcribe?seconds=N   the recording itself as the body (audio/*), up to 25 MB
 *                                  -> { text, segments: [{ start, end, text }], minutes, quota }
 *   POST /api/diag/ai?task=…       runs a task with no account or usage, for checking the provider
 *                                  after a deploy. Only with the DIAG_KEY secret in X-Diag-Key.
 *
 * Errors carry a `code` for the app: off (no AI set up), verify (confirm your university email
 * first), plus (a Plus feature), limit (this month's allowance is used up), busy, failed.
 */
import { timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { AiError, COSTS, TASKS, providerFor } from './ai.js';
import { KINDS, PLANS, PRICES, monthKey, resetsAt } from './plans.js';
import { CORS, HttpError } from './util.js';

export const AI_SCHEMA = `
  CREATE TABLE IF NOT EXISTS usage (uid TEXT NOT NULL, month TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (uid, month, kind)) WITHOUT ROWID;
`;

export const MAX_AUDIO = 25 * 1024 * 1024;
const LABELS = {
  transcribeMinutes: 'minutes of lecture transcription',
  summaries: 'AI lecture summaries',
  quizzes: 'AI quiz and mock exam generations',
  assistant: 'AI assistant requests',
  flashcardSets: 'AI flashcard sets',
};

/**
 * Sends a space every 10 seconds while slow work runs, then its JSON. Phones and browsers keep the
 * connection open, and leading spaces don't change the JSON.
 */
function streamed(work) {
  const { readable, writable } = new TransformStream();
  const out = writable.getWriter();
  const enc = new TextEncoder();
  const keepAlive = setInterval(() => out.write(enc.encode(' ')).catch(() => {}), 10_000);
  work().then(async (result) => {
    clearInterval(keepAlive);
    try {
      await out.write(enc.encode(JSON.stringify(result)));
      await out.close();
    } catch {}
  });
  return new Response(readable, { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } });
}

export const aiMethods = {
  /** 'plus' with an active subscription (or for the app owner, to test with), else 'free'. */
  planOf(u) {
    if (this.isAdmin(u)) return 'plus';
    return this.hasPlus?.(u) ? 'plus' : 'free';
  },

  usedBy(u, month = monthKey()) {
    const used = Object.fromEntries(Object.keys(KINDS).map((k) => [k, 0]));
    for (const r of this.sql.exec('SELECT kind, n FROM usage WHERE uid = ? AND month = ?', u.id, month)) if (r.kind in used) used[r.kind] = r.n;
    return used;
  },

  addUsage(u, kind, n, month = monthKey()) {
    this.sql.exec('INSERT INTO usage (uid, month, kind, n) VALUES (?, ?, ?, MAX(0, ?)) ON CONFLICT (uid, month, kind) DO UPDATE SET n = MAX(0, n + ?)', u.id, month, kind, n, n);
  },

  planInfo(u) {
    const id = this.planOf(u);
    const plan = PLANS[id];
    return {
      plan: id,
      name: plan.name,
      limits: plan.limits,
      features: plan.features,
      used: this.usedBy(u),
      resetsAt: resetsAt(),
      ai: !!providerFor(this.env),
      aiNeedsVerify: this.codesOn && !u.verified,
      owner: this.isAdmin(u),
      prices: PRICES,
      /** Both plans, so the app can compare them. */
      compare: { free: { limits: PLANS.free.limits, features: PLANS.free.features }, plus: { limits: PLANS.plus.limits, features: PLANS.plus.features } },
      subscription: this.subscriptionView?.(u) ?? null,
      payments: this.paymentsInfo?.() ?? { on: false },
    };
  },

  /** Whether this account may use AI at all right now. Returns the provider. */
  aiCheck(u, feature) {
    const p = providerFor(this.env);
    if (!p) throw new HttpError(503, 'UniCircle AI isn’t switched on yet.', 'off');
    if (u.suspended) throw new HttpError(403, 'Your account is suspended.', 'suspended');
    // One university email, one allowance: made-up accounts can't keep getting a fresh one.
    if (this.codesOn && !u.verified) throw new HttpError(403, 'Confirm your university email to use UniCircle AI.', 'verify');
    if (feature && !PLANS[this.planOf(u)].features[feature]) throw new HttpError(403, 'That’s part of UniCircle Plus.', 'plus');
    if (!this.allow(`ai:${u.id}`, 10, 60_000) || !this.allow(`aid:${u.id}`, 300, 86_400_000, true)) throw new HttpError(429, 'That’s a lot of AI at once. Wait a minute and try again.', 'busy');
    if (!this.allow('ai:all', 20_000, 86_400_000, true)) throw new HttpError(503, 'UniCircle AI is very busy today. Try again tomorrow.', 'busy');
    return p;
  },

  /** Takes `n` from this month's allowance, or refuses if there isn't enough left. */
  reserve(u, kind, n) {
    const limit = PLANS[this.planOf(u)].limits[kind];
    const used = this.usedBy(u)[kind];
    if (used + n > limit) {
      const left = Math.max(0, limit - used);
      const msg =
        kind === 'transcribeMinutes' && left > 0
          ? `That recording needs ${n} minutes of transcription, and you have ${left} left this month.`
          : `You’ve used all ${limit} ${LABELS[kind]} for this month.`;
      throw new HttpError(429, msg, 'limit');
    }
    const month = monthKey();
    this.addUsage(u, kind, n, month);
    return month;
  },

  aiFailure(e) {
    if (e instanceof HttpError) return e;
    if (e instanceof AiError) return new HttpError(e.status, e.message, e.code);
    console.error('ai', e);
    return new HttpError(502, 'UniCircle AI couldn’t answer just now. Try again.', 'failed');
  },

  async aiRun(u, task, body) {
    const cost = COSTS[task];
    if (!cost || !TASKS[task]) throw new HttpError(404, 'Not found');
    const p = this.aiCheck(u, cost.feature);
    const month = this.reserve(u, cost.kind, 1);
    try {
      const out = await TASKS[task](p, body || {});
      return { ...out, quota: this.planInfo(this.user(u.id) || u) };
    } catch (e) {
      this.addUsage(u, cost.kind, -1, month);
      throw this.aiFailure(e);
    }
  },

  /**
   * Transcription takes about a fifth of the recording's length (12 minutes for an hour), so the
   * reply starts at once and sends a space every 10 seconds until the JSON is ready: phones and
   * browsers keep the connection open, and leading spaces don't change the JSON. Problems found
   * before the work starts get a normal error status; ones after come as { error, code } in the body.
   */
  async aiTranscribe(u, request, url) {
    const p = this.aiCheck(u);
    const seconds = Number(url.searchParams.get('seconds'));
    if (!(seconds > 0) || seconds > 4 * 3600) throw new HttpError(400, 'Send the recording’s length in seconds (up to 4 hours).');
    const type = (request.headers.get('Content-Type') || '').toLowerCase();
    if (!/^(audio\/|video\/(mp4|webm)|application\/octet-stream)/.test(type)) throw new HttpError(415, 'Send the recording as audio.');
    if (Number(request.headers.get('Content-Length') || 0) > MAX_AUDIO) throw new HttpError(413, 'That recording is too large to transcribe (25 MB at most).');
    const minutes = Math.max(1, Math.ceil(seconds / 60));
    const month = this.reserve(u, 'transcribeMinutes', minutes);
    let bytes;
    try {
      bytes = await request.arrayBuffer();
      if (bytes.byteLength > MAX_AUDIO) throw new HttpError(413, 'That recording is too large to transcribe (25 MB at most).');
      if (bytes.byteLength < 800) throw new HttpError(400, 'That recording is empty.');
    } catch (e) {
      this.addUsage(u, 'transcribeMinutes', -minutes, month);
      throw this.aiFailure(e);
    }
    return streamed(async () => {
      try {
        const r = await p.transcribe({ bytes, contentType: type });
        if (!r.text) throw new AiError('failed', 'No speech was found in that recording.', 422);
        // Charge what was really transcribed, which can be less than the app said (never more than the allowance).
        const actual = r.duration > 0 ? Math.max(1, Math.ceil(r.duration / 60)) : minutes;
        if (actual !== minutes) {
          const limit = PLANS[this.planOf(u)].limits.transcribeMinutes;
          const used = this.usedBy(u, month).transcribeMinutes;
          this.addUsage(u, 'transcribeMinutes', Math.min(actual - minutes, limit - used), month);
        }
        return { text: r.text, segments: r.segments, minutes: actual, quota: this.planInfo(this.user(u.id) || u) };
      } catch (e) {
        this.addUsage(u, 'transcribeMinutes', -minutes, month);
        const he = this.aiFailure(e);
        return { error: he.message, code: he.code || 'failed', status: he.status };
      }
    });
  },

  /** Checks the AI provider after a deploy, without an account. Off unless DIAG_KEY is set. */
  async aiDiag(request, url, body) {
    const key = String(this.env.DIAG_KEY || '');
    const given = String(request.headers.get('X-Diag-Key') || '');
    const okKey = key.length >= 32 && given.length === key.length && timingSafeEqual(Buffer.from(given), Buffer.from(key));
    if (!okKey) throw new HttpError(404, 'Not found');
    if (!this.allow('diag', 60, 3_600_000, true)) throw new HttpError(429, 'Too many checks.');
    const p = providerFor(this.env);
    if (!p) throw new HttpError(503, 'No AI provider.', 'off');
    const task = url.searchParams.get('task') || '';
    try {
      if (task === 'transcribe') {
        // Streamed like the real route, so a check after a deploy tests long recordings the same way.
        const bytes = await request.arrayBuffer();
        const contentType = request.headers.get('Content-Type') || '';
        return streamed(async () => {
          const t0 = Date.now();
          try {
            return { provider: p.name, ...(await p.transcribe({ bytes, contentType })), took: Date.now() - t0 };
          } catch (e) {
            return { provider: p.name, error: String(e.message), took: Date.now() - t0 };
          }
        });
      }
      if (!TASKS[task]) throw new HttpError(404, 'No such task');
      return { provider: p.name, result: await TASKS[task](p, body || {}), ...(url.searchParams.get('raw') ? { raw: p.lastRaw } : {}) };
    } catch (e) {
      if (url.searchParams.get('raw')) return { provider: p.name, error: String(e.message), raw: p.lastRaw };
      throw this.aiFailure(e);
    }
  },
};
