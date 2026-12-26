import { type AiFailure, type AiRequest, buildPrompt, LIMITS, readRequest, readResult, SCHEMAS } from '../_shared/contract.ts';
import type { Asked, Reply } from './claude.ts';

export type Turn = 'ok' | 'limit' | 'month' | 'busy';

/** Everything that touches the outside world, so the rules here can be tested without it. */
export interface Outside {
  /** The person this sign-in token belongs to, or null if it isn't valid. */
  whoIs: (token: string) => Promise<string | null>;
  /** Counts one question against today's limit before anything is spent. */
  takeTurn: (person: string) => Promise<Turn>;
  /** Records the cost. A question that got no answer is handed back. */
  finishTurn: (person: string, micros: number, answered: boolean) => Promise<void>;
  askClaude: (asked: Asked) => Promise<Reply>;
  /** Notes what went wrong. Never given anything the person said or sent. */
  note: (what: string) => void;
}

const MOST_BYTES = LIMITS.image + 200_000;

const STATUS: Record<AiFailure, number> = { offline: 502, limit: 429, month: 429, busy: 503, off: 503, failed: 502 };

const send = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
const fail = (error: AiFailure, status = STATUS[error]): Response => send({ error }, status);

/** Stops reading as soon as a request is too big, whatever size it claimed to be. */
const readBody = async (request: Request): Promise<unknown> => {
  if (Number(request.headers.get('content-length') ?? 0) > MOST_BYTES || !request.body) return null;
  const reader = request.body.getReader();
  const words = new TextDecoder();
  let size = 0;
  let json = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MOST_BYTES) {
      await reader.cancel();
      return null;
    }
    json += words.decode(value, { stream: true });
  }
  try {
    return JSON.parse(json + words.decode());
  } catch {
    return null;
  }
};

const nameOf = (error: unknown): string => (error instanceof Error ? error.name : 'unknown');

export const handle = async (request: Request, outside: Outside): Promise<Response> => {
  if (request.method !== 'POST') return fail('failed', 405);

  const token = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
  let person: string | null = null;
  try {
    person = token ? await outside.whoIs(token) : null;
  } catch (error) {
    outside.note(`sign-in check: ${nameOf(error)}`);
    return fail('busy');
  }
  if (!person) return fail('failed', 401);

  const asked: AiRequest | null = readRequest(await readBody(request));
  if (!asked) return fail('failed', 400);

  let turn: Turn;
  try {
    turn = await outside.takeTurn(person);
  } catch (error) {
    // Without a working count there is no limit, so nothing is sent.
    outside.note(`take turn: ${nameOf(error)}`);
    return fail('busy');
  }
  if (turn !== 'ok') return fail(turn);

  let reply: Reply;
  try {
    reply = await outside.askClaude({ ...buildPrompt(asked), schema: SCHEMAS[asked.task] });
  } catch (error) {
    outside.note(`ask: ${nameOf(error)}`);
    reply = { kind: 'busy', micros: 0 };
  }

  const result = reply.kind === 'answer' ? readResult(asked, reply.data) : null;
  if (reply.kind !== 'answer') outside.note(`${asked.task}: ${reply.kind}`);
  try {
    await outside.finishTurn(person, reply.micros, result !== null);
  } catch (error) {
    outside.note(`finish turn: ${nameOf(error)}`);
  }
  if (result) return send({ result }, 200);
  return fail(reply.kind === 'busy' ? 'busy' : 'failed');
};
