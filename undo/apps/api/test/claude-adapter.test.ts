import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ClaudeDatingAi } from '../src/ai/claude';
import { AiError, type ProfileFacts } from '../src/ai/model';

// A stand-in for Anthropic's Messages API that streams back what each test sets, and records what
// Anthropic's SDK actually sent, so the request shape is checked without a real key.
let server: Server;
let baseURL = '';
let requests: Array<{ path: string; headers: IncomingMessage['headers']; body: Record<string, unknown> }> = [];
let respond: (res: ServerResponse) => void = () => undefined;

function sse(res: ServerResponse, text: string, stopReason = 'end_turn', model = 'test-model') {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  send('message_start', {
    type: 'message_start',
    message: { id: 'msg_test', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 321, output_tokens: 1 } },
  });
  send('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  // Split in two, as a real stream would.
  const half = Math.floor(text.length / 2);
  send('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(0, half) } });
  send('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(half) } });
  send('content_block_stop', { type: 'content_block_stop', index: 0 });
  send('message_delta', { type: 'message_delta', delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 45 } });
  send('message_stop', { type: 'message_stop' });
  res.end();
}

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      requests.push({ path: req.url ?? '', headers: req.headers, body: JSON.parse(Buffer.concat(chunks).toString() || '{}') });
      respond(res);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
});
beforeEach(() => {
  requests = [];
});

const ai = () => new ClaudeDatingAi({ apiKey: 'sk-ant-test-key', coachModel: 'test-model', sparkModel: 'test-model', baseURL, maxRetries: 0 });
const person: ProfileFacts = { intents: ['Relationship'], interests: ['Coffee'], languages: ['English'], bio: 'Hi', prompts: [], songs: [] };
const question = { round: 1, level: 'light' as const, kind: 'choice' as const, people: [person, person] as [ProfileFacts, ProfileFacts], asked: [] };

describe('Claude adapter (Anthropic SDK)', () => {
  it('sends a structured-output request and reads the streamed answer', async () => {
    respond = (res) => sse(res, JSON.stringify({ question: 'Beach or mountains?', optionA: 'Beach', optionB: 'Mountains' }));
    const out = await ai().sparkQuestion(question);
    expect(out).toEqual({
      value: { question: 'Beach or mountains?', optionA: 'Beach', optionB: 'Mountains' },
      model: 'test-model',
      tokensIn: 321,
      tokensOut: 45,
    });
    const r = requests[0]!;
    expect(r.path).toBe('/v1/messages');
    // This SDK version sends the key as a bearer token, with the API version header.
    expect(r.headers.authorization).toBe('Bearer sk-ant-test-key');
    expect(r.headers['anthropic-version']).toBeTruthy();
    expect(r.body).toMatchObject({ model: 'test-model', max_tokens: 4000, stream: true });
    expect(r.body.thinking).toBeUndefined();
    const config = r.body.output_config as { effort: string; format: { type: string; schema: Record<string, unknown> } };
    expect(config.effort).toBe('low');
    expect(config.format.type).toBe('json_schema');
    expect(config.format.schema).toMatchObject({ type: 'object', additionalProperties: false, required: ['question', 'optionA', 'optionB'] });
    expect(String(r.body.system)).toContain('You never see their chat');
  });

  it('sends each photo as a labelled JPEG for Profile Coach', async () => {
    const review = {
      summary: 'Good.',
      photos: [{ photo: 1, score: 8, strengths: 'Clear.', improvements: 'None.', issues: [] }],
      order: [1],
      orderReason: 'Only one.',
      variety: 'Add more.',
      bios: ['a', 'b', 'c'],
      prompts: [],
    };
    respond = (res) => sse(res, JSON.stringify(review));
    const out = await ai().coachProfile({ about: 'I love coffee and long walks.', profile: person, photos: [Buffer.from('jpegbytes')], answered: [], offered: [{ promptId: 'perfect_sunday', question: 'My idea of a perfect Sunday' }] });
    expect(out.value).toEqual(review);
    const content = (requests[0]!.body.messages as Array<{ content: Array<Record<string, unknown>> }>)[0]!.content;
    expect(content.map((c) => c.type)).toEqual(['text', 'text', 'image', 'text']);
    expect(content[1]).toEqual({ type: 'text', text: 'Photo 1' });
    expect(content[2]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from('jpegbytes').toString('base64') } });
    expect((requests[0]!.body.output_config as { effort: string }).effort).toBe('medium');
  });

  it('reports refusals, cut-off and malformed answers, and API errors', async () => {
    const failure = async () => {
      try {
        await ai().sparkQuestion(question);
        return 'no error';
      } catch (err) {
        return err instanceof AiError ? err.failure : String(err);
      }
    };
    respond = (res) => sse(res, 'I can’t help with that.', 'refusal');
    expect(await failure()).toBe('refused');
    respond = (res) => sse(res, '{"question": "Beach or', 'max_tokens');
    expect(await failure()).toBe('invalid');
    respond = (res) => sse(res, 'not json at all');
    expect(await failure()).toBe('invalid');
    respond = (res) => sse(res, JSON.stringify({ question: 'Missing options' }));
    expect(await failure()).toBe('invalid');
    respond = (res) => {
      res.writeHead(529, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }));
    };
    expect(await failure()).toBe('unavailable');
    respond = (res) => {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'Bad image' } }));
    };
    expect(await failure()).toBe('invalid');
  });
});
