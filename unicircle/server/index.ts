/**
 * UniCircle AI server.
 *
 * A small HTTP service the mobile app calls for AI features, so the Anthropic API key never ships
 * inside the app. Each endpoint returns JSON in the exact shape the app's on-device engine returns,
 * so the app can fall back to on-device mode on any error.
 *
 *   ANTHROPIC_API_KEY=... npm start         (listens on PORT, default 8787)
 *
 * Endpoints: POST /ai/summarise, /ai/flashcards, /ai/quiz, /ai/ask, /ai/assignment, /ai/revision-plan,
 *            /ai/transcribe (needs a speech-to-text provider; see README),
 *            /safety/photo (checks a profile photo before anyone else can see it).
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

const MODEL = 'claude-opus-5-5';
const PORT = Number(process.env.PORT || 8787);
const MAX_BODY = 2_000_000; // ~2 MB of JSON: a long lecture transcript fits comfortably.

const client = new Anthropic();

const SYSTEM = `You are UniCircle's study assistant for university students in the UK, across every subject and level.
Write in clear British English. Be accurate, concise and encouraging. Ground everything in the student's own material when it is provided, and say plainly when something is not covered by it.
Support learning rather than replacing it: never write assessed work for the student. For coursework, give plans, guidance and feedback only.`;

/** One structured call to Claude. Returns the parsed object or throws. */
async function structured<T extends z.ZodType>(schema: T, prompt: string, effort: 'low' | 'medium' | 'high' = 'medium'): Promise<z.infer<T>> {
  const res = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    output_config: { effort, format: betaZodOutputFormat(schema) },
    // If a safety classifier declines, re-run on the default fallback model inside the same call.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    messages: [{ role: 'user', content: prompt }],
  });
  if (res.stop_reason === 'refusal') throw new HttpError(422, 'The request was declined.');
  if (!res.parsed_output) throw new HttpError(502, 'Model returned no structured output.');
  return res.parsed_output;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const Summary = z.object({
  overview: z.string().describe('2-3 sentence overview of the lecture'),
  keyPoints: z.array(z.string()).describe('4-7 key points, each one sentence'),
  important: z.array(z.string()).describe('Things the lecturer flagged as important or examinable, max 4'),
  terms: z.array(z.object({ term: z.string(), definition: z.string() })).describe('Key terms with concise definitions, max 10'),
});
const Cards = z.object({ cards: z.array(z.object({ front: z.string(), back: z.string() })) });
const Quiz = z.object({
  questions: z.array(z.object({ prompt: z.string(), options: z.array(z.string()), answer: z.number().int(), explanation: z.string() })),
});
const Answer = z.object({ text: z.string(), sources: z.array(z.string()) });
const Guidance = z.object({
  plan: z.array(z.object({ title: z.string(), due: z.string().describe('ISO 8601 date') })),
  tips: z.array(z.string()),
  feedback: z.array(z.string()),
});
const Plan = z.object({ tasks: z.array(z.object({ date: z.string().describe('ISO 8601 date'), topicId: z.string(), task: z.string(), done: z.boolean() })) });

type Handler = (body: any, req: IncomingMessage) => Promise<unknown>;

/* ------------------------------------------------------------------ */
/* Profile photo safety                                                */
/* ------------------------------------------------------------------ */

const PhotoVerdict = z.object({
  allowed: z.boolean().describe('true only if the photo is fine as a profile picture on a student app'),
  category: z
    .enum(['ok', 'sexual', 'nudity', 'hate', 'violence', 'terrorism', 'self_harm', 'drugs', 'weapons', 'harassment', 'other'])
    .describe('the main problem, or ok'),
  reason: z.string().describe('one short, neutral sentence the student will see, e.g. "It shows a hate symbol."'),
});

const PHOTO_POLICY = `You check profile photos for UniCircle, an app for UK university students. Many users are 18-19 and it is used on campus, so photos must be fine for a professional, mixed audience.

Reject (allowed=false) if the image contains or promotes any of:
- sexual: sexual acts, sexually suggestive poses or focus, lingerie or underwear as the focus, fetish content, sexualised minors (always reject)
- nudity: exposed genitals, buttocks or female nipples, including cartoons or art
- hate: racism or any hate against people for race, ethnicity, nationality, religion, sex, gender identity, sexuality or disability; hate symbols (e.g. swastikas, SS runes, white-power or other extremist hand signs, Confederate battle flag used as hate), slurs or hateful text, blackface, mocking stereotypes
- violence: gore, blood, injuries, dead bodies, people being hurt, threats, animal cruelty
- terrorism: terrorist or violent-extremist groups, flags, logos, leaders or propaganda; glorifying attacks
- weapons: guns, knives or other weapons shown in a threatening way or as the focus
- self_harm: self-harm or suicide
- drugs: illegal drug use or paraphernalia as the focus
- harassment: a photo meant to mock, shame or target a real person, or someone else's private image
- other: anything else clearly unsuitable for a student profile (e.g. graphic shock content, explicit text)

Allow ordinary photos: a face or selfie, a group of friends, a pet, a landscape, a hobby, sport, graduation, a meme or drawing that breaks none of the rules above, a blank or abstract image. Swimwear at a beach or pool, religious dress, tattoos, and fancy dress are fine unless they break a rule. Do not judge looks, race, gender or disability: those are never a reason to reject. When something is genuinely unclear, reject it: the student can choose another photo.

Write "reason" as one short, neutral sentence addressed to the student, without repeating slurs or describing explicit details.`;

/** Recent photo checks per client, to stop someone hammering the checker with bad uploads. */
const photoChecks = new Map<string, number[]>();
function rateLimitPhoto(req: IncomingMessage) {
  const who = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
  const hourAgo = Date.now() - 3_600_000;
  const recent = (photoChecks.get(who) || []).filter((t) => t > hourAgo);
  if (recent.length >= 20) throw new HttpError(429, 'Too many photos tried. Try again in an hour.');
  photoChecks.set(who, [...recent, Date.now()]);
}

async function checkPhoto(image: unknown, req: IncomingMessage) {
  if (typeof image !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(image) || image.length < 100) throw new HttpError(400, 'Send the photo as a base64 JPEG.');
  if (image.length > 1_500_000) throw new HttpError(413, 'Photo too large');
  rateLimitPhoto(req);
  const res = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 2000,
    system: PHOTO_POLICY,
    output_config: { effort: 'low', format: betaZodOutputFormat(PhotoVerdict) },
    // If a safety classifier declines, the default fallback model gives the verdict instead.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } },
          { type: 'text', text: 'Can this be used as a profile photo?' },
        ],
      },
    ],
  });
  // Fail closed: if no model would assess it, or the answer is unusable, the photo is not allowed.
  if (res.stop_reason === 'refusal' || !res.parsed_output) {
    return { allowed: false, category: 'other', reason: 'This photo can’t be used. Please choose a different one.' };
  }
  const v = res.parsed_output;
  return v.allowed && v.category === 'ok' ? { allowed: true, category: 'ok', reason: '' } : { ...v, allowed: false };
}

const routes: Record<string, Handler> = {
  '/safety/photo': ({ image }, req) => checkPhoto(image, req),

  '/ai/summarise': ({ transcript, title }) =>
    structured(Summary, `Summarise this lecture "${title}" for revision.\n\n<transcript>\n${transcript}\n</transcript>`),

  '/ai/flashcards': ({ text }) =>
    structured(Cards, `Create 10-15 flashcards that test understanding (not trivia) from this material. Keep answers under 40 words.\n\n<material>\n${text}\n</material>`, 'low'),

  '/ai/quiz': ({ text }) =>
    structured(
      Quiz,
      `Write 6 multiple-choice questions from this material. Each has exactly 4 options, one correct; "answer" is the 0-based index of the correct option. Distractors must be plausible. The explanation says why the answer is right.\n\n<material>\n${text}\n</material>`,
    ),

  '/ai/ask': ({ question, history = [], material = [], profile = {} }) => {
    const notes = material.map((m: { title: string; text: string }) => `<lecture title="${m.title}">\n${m.text}\n</lecture>`).join('\n');
    const convo = history.map((h: { role: string; text: string }) => `${h.role === 'user' ? 'Student' : 'Assistant'}: ${h.text}`).join('\n');
    return structured(
      Answer,
      `The student studies ${profile.course || 'at university'} (${profile.level || 'undergraduate'}).\n\nTheir lecture material:\n${notes || '(none yet)'}\n\nConversation so far:\n${convo || '(new conversation)'}\n\nStudent: ${question}\n\nAnswer clearly at the right level, using **bold** for key terms and "• " for bullet points. Put the titles of the lectures you drew on in "sources" (empty if none). If the material doesn't cover it, say so, then give a brief general explanation and suggest checking with their lecturer.`,
    );
  },

  '/ai/assignment': ({ assignment, moduleName, today }) =>
    structured(
      Guidance,
      `Today is ${today}. Help the student plan and improve this coursework without writing it for them.\n\nModule: ${moduleName}\nType: ${assignment.kind}\nTitle: ${assignment.title}\nDue: ${assignment.due}\nWord limit: ${assignment.wordCount ?? 'n/a'}\n\n<brief>\n${assignment.brief}\n</brief>\n\n<draft>\n${assignment.draft || '(no draft yet)'}\n</draft>\n\nReturn: "plan" — 4-6 dated steps from today to the deadline; "tips" — 3 specific tips for this assignment; "feedback" — 3-5 specific, actionable comments on the draft (structure, argument, evidence, referencing, academic style), or one line inviting them to add a draft if empty.`,
    ),

  '/ai/revision-plan': ({ exam, today }) =>
    structured(
      Plan,
      `Today is ${today}. Build a day-by-day revision plan for this exam on ${exam.date} (${exam.format}). Topics with ids and confidence (0 = not started, 3 = confident):\n${exam.topics.map((t: any) => `- ${t.id}: ${t.name} (confidence ${t.confidence})`).join('\n')}\n\nGive weaker topics more sessions, use active recall, spaced practice and timed past-paper practice, at most 2 tasks a day, ending the day before the exam. Use the topic ids exactly. Set done to false.`,
    ),
};

function send(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': process.env.CORS_ORIGIN || '*',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

async function readJson(req: IncomingMessage): Promise<any> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'Request too large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new HttpError(400, 'Invalid JSON');
  }
}

createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, { ok: true, model: MODEL });
  const route = req.url && routes[req.url];
  if (req.url === '/ai/transcribe') return send(res, 501, { error: 'Transcription needs a speech-to-text provider. See server/README.md.' });
  if (req.method !== 'POST' || !route) return send(res, 404, { error: 'Not found' });
  try {
    send(res, 200, await route(await readJson(req), req));
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message });
    if (e instanceof Anthropic.RateLimitError) return send(res, 429, { error: 'Busy, try again shortly' });
    if (e instanceof Anthropic.APIError) {
      console.error('[anthropic]', e.status, e.message);
      return send(res, 502, { error: 'AI service error' });
    }
    console.error(e);
    send(res, 500, { error: 'Server error' });
  }
}).listen(PORT, () => console.log(`UniCircle AI server on :${PORT} using ${MODEL}`));
