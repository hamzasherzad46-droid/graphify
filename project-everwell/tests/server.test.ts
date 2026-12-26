import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { SCHEMAS } from '../supabase/functions/_shared/contract';
import { type Asked, costOf, makeAsk, type Reply } from '../supabase/functions/ai/claude';
import { handle, type Outside, type Turn } from '../supabase/functions/ai/handler';

const SECRET = 'my neighbour Doreen has the spare key';

const setUp = (reply: Reply | Error = { kind: 'answer', data: { signs: ['money'] }, micros: 900 }, turn: Turn = 'ok') => {
  const asked: Asked[] = [];
  const finished: unknown[][] = [];
  const notes: string[] = [];
  const outside: Outside = {
    whoIs: async (token) => (token === 'good' ? 'person-1' : null),
    takeTurn: async () => turn,
    finishTurn: async (...rest) => void finished.push(rest),
    askClaude: async (question) => {
      asked.push(question);
      if (reply instanceof Error) throw reply;
      return reply;
    },
    note: (what) => void notes.push(what),
  };
  return { outside, asked, finished, notes };
};

const post = (body: unknown, token: string | null = 'good') =>
  new Request('https://example.com/functions/v1/ai', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const real = { task: 'real', message: `Pay £2.99 now. ${SECRET}`, image: null };

describe('the server', () => {
  it('answers, and counts what it cost', async () => {
    const { outside, finished, asked } = setUp();
    const response = await handle(post(real), outside);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ result: { signs: ['money'] } });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(finished).toEqual([['person-1', 900, true]]);
    expect(asked[0]?.schema).toBe(SCHEMAS.real);
  });

  it.each([null, 'bad'])('sends nothing for someone who isn’t signed in (%s)', async (token) => {
    const { outside, asked } = setUp();
    expect((await handle(post(real, token), outside)).status).toBe(401);
    expect(asked).toHaveLength(0);
  });

  it.each(['limit', 'month', 'busy'] as const)('sends nothing once the limit is reached: %s', async (turn) => {
    const { outside, asked } = setUp(undefined, turn);
    expect(await (await handle(post(real), outside)).json()).toEqual({ error: turn });
    expect(asked).toHaveLength(0);
  });

  it('sends nothing if the count is broken', async () => {
    const { outside, asked } = setUp();
    outside.takeTurn = async () => Promise.reject(new Error('down'));
    expect((await handle(post(real), outside)).status).toBe(503);
    expect(asked).toHaveLength(0);
  });

  it.each(['', 'not json', '[]', '{"task":"anything"}', 'x'.repeat(3_300_000)])('turns away anything it doesn’t understand', async (body) => {
    const { outside, asked } = setUp();
    expect((await handle(post(body), outside)).status).toBe(400);
    expect(asked).toHaveLength(0);
  });

  it('hands the question back when there was no answer', async () => {
    for (const reply of [{ kind: 'refusal', micros: 5 }, { kind: 'busy', micros: 0 }, new Error('lost')] as const) {
      const { outside, finished } = setUp(reply);
      const response = await handle(post(real), outside);
      expect(response.status).toBeGreaterThanOrEqual(500);
      expect(finished[0]?.[2]).toBe(false);
    }
  });

  it('never notes down what anyone said', async () => {
    for (const reply of [{ kind: 'unfinished', micros: 5 }, new Error(SECRET)] as const) {
      const { outside, notes } = setUp(reply);
      await handle(post(real), outside);
      expect(notes.length).toBeGreaterThan(0);
      expect(notes.join(' ')).not.toContain('Doreen');
    }
  });

  it('checks the AI’s words before passing them on', async () => {
    const { outside } = setUp({
      kind: 'answer',
      data: { kind: 'tech', answer: 'That website is safe.', steps: [], sure: true, area: null, page: null },
      micros: 1,
    });
    const response = await handle(post({ task: 'ask', said: 'is this site ok', device: null, history: [] }), outside);
    expect((await response.json()).result).toMatchObject({ kind: 'scam', answer: '' });
  });
});

describe('asking Claude', () => {
  const usage = { input_tokens: 1000, output_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  const client = (status: number, body: unknown, sent: Request[] = []) =>
    new Anthropic({
      apiKey: 'test',
      maxRetries: 0,
      fetch: async (url, init) => {
        sent.push(new Request(url as string, init as RequestInit));
        return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
      },
    });
  const message = (stop_reason: string, text: string) => ({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text }],
    stop_reason,
    usage,
  });
  const question: Asked = { system: 'Rules', user: 'Hello', image: 'aGVsbG8=', schema: SCHEMAS.real };

  it('sends the rules, the photo and the shape of the answer', async () => {
    const sent: Request[] = [];
    const reply = await makeAsk(client(200, message('end_turn', '{"signs":[]}'), sent))(question);
    expect(reply).toEqual({ kind: 'answer', data: { signs: [] }, micros: 7500 });
    expect(sent[0]?.headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(await sent[0]?.json()).toMatchObject({
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema' } },
      messages: [{ role: 'user', content: [{ type: 'image' }, { type: 'text', text: 'Hello' }] }],
    });
  });

  it.each([
    [200, message('refusal', ''), 'refusal'],
    [200, message('max_tokens', '{"signs":['), 'unfinished'],
    [200, message('schema_enforcement_failed', '{}'), 'unfinished'],
    [200, message('end_turn', 'Sorry'), 'unfinished'],
    [400, { type: 'error', error: { type: 'invalid_request_error', message: 'no' } }, 'unfinished'],
    [429, { type: 'error', error: { type: 'rate_limit_error', message: 'no' } }, 'busy'],
    [529, { type: 'error', error: { type: 'overloaded_error', message: 'no' } }, 'busy'],
  ])('copes with %s', async (status, body, kind) => {
    expect((await makeAsk(client(status, body))(question)).kind).toBe(kind);
  });

  it('counts cached words too', () => {
    expect(costOf({ ...usage, cache_creation_input_tokens: 100, cache_read_input_tokens: 1000 } as never)).toBe(8625);
  });
});
