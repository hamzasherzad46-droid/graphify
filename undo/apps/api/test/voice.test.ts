import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiErrorBody, ConversationSummaryDto, MeDto, MessageDto, MessagesPageDto, ReportDetailDto } from '@undo/shared';
import { HttpError } from '../src/errors';
import { parseRange, processVoice, VOICE_PEAKS } from '../src/media/audio';
import { auth, createPerson, createTestContext, json, makeMatch, multipartBody, type Person, type TestContext } from './helpers';

/** A WAV file with a sine tone (or silence), optionally with a metadata chunk before the data. */
function makeWav(opts: {
  seconds: number;
  rate?: number;
  channels?: number;
  format?: 'pcm16' | 'float32' | 'pcm24';
  amplitude?: number;
  metadata?: string;
  streamingHeader?: boolean;
}): Buffer {
  const rate = opts.rate ?? 16_000;
  const channels = opts.channels ?? 1;
  const format = opts.format ?? 'pcm16';
  const bytes = format === 'pcm16' ? 2 : format === 'pcm24' ? 3 : 4;
  const frames = Math.round(opts.seconds * rate);
  const data = Buffer.alloc(frames * channels * bytes);
  const amp = opts.amplitude ?? 0.5;
  for (let i = 0; i < frames; i++) {
    const v = amp * Math.sin((2 * Math.PI * 440 * i) / rate);
    for (let ch = 0; ch < channels; ch++) {
      const at = (i * channels + ch) * bytes;
      if (format === 'pcm16') data.writeInt16LE(Math.round(v * 32767), at);
      else if (format === 'float32') data.writeFloatLE(v, at);
      else data.writeIntLE(Math.round(v * 8_388_607), at, 3);
    }
  }
  const fmt = Buffer.alloc(24);
  fmt.write('fmt ', 0, 'ascii');
  fmt.writeUInt32LE(16, 4);
  fmt.writeUInt16LE(format === 'float32' ? 3 : 1, 8);
  fmt.writeUInt16LE(channels, 10);
  fmt.writeUInt32LE(rate, 12);
  fmt.writeUInt32LE(rate * channels * bytes, 16);
  fmt.writeUInt16LE(channels * bytes, 20);
  fmt.writeUInt16LE(bytes * 8, 22);
  const chunks = [fmt];
  if (opts.metadata) {
    const text = Buffer.from(opts.metadata.length % 2 ? `${opts.metadata} ` : opts.metadata);
    const list = Buffer.alloc(8);
    list.write('LIST', 0, 'ascii');
    list.writeUInt32LE(text.length, 4);
    chunks.push(list, text);
  }
  const dataHeader = Buffer.alloc(8);
  dataHeader.write('data', 0, 'ascii');
  dataHeader.writeUInt32LE(opts.streamingHeader ? 0 : data.length, 4);
  chunks.push(dataHeader, data);
  const body = Buffer.concat(chunks);
  const riff = Buffer.alloc(12);
  riff.write('RIFF', 0, 'ascii');
  riff.writeUInt32LE(opts.streamingHeader ? 0 : body.length + 4, 4);
  riff.write('WAVE', 8, 'ascii');
  return Buffer.concat([riff, body]);
}

function codeOf(fn: () => unknown): string {
  try {
    fn();
  } catch (err) {
    if (err instanceof HttpError) return err.code;
    throw err;
  }
  return 'ok';
}

describe('voice recordings', () => {
  it('are rewritten as 16 kHz mono 16-bit WAV from the samples alone', () => {
    const out = processVoice(makeWav({ seconds: 1.5, rate: 48_000, channels: 2, metadata: 'INFOISFTiPhone of Sam, 51.5072 -0.1276' }));
    expect(out.durationMs).toBe(1500);
    expect(out.wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(out.wav.readUInt16LE(20)).toBe(1);
    expect(out.wav.readUInt16LE(22)).toBe(1);
    expect(out.wav.readUInt32LE(24)).toBe(16_000);
    expect(out.wav.readUInt16LE(34)).toBe(16);
    expect(out.wav.readUInt32LE(40)).toBe(1.5 * 16_000 * 2);
    expect(out.wav.length).toBe(44 + 1.5 * 16_000 * 2);
    expect(out.wav.includes(Buffer.from('iPhone'))).toBe(false);
    expect(out.peaks).toHaveLength(VOICE_PEAKS);
    expect(Math.max(...out.peaks)).toBe(100);
    expect(out.sha256).toHaveLength(32);
  });

  it('accepts float WAV, other sample rates and a header left open by a recorder', () => {
    expect(processVoice(makeWav({ seconds: 2, format: 'float32', rate: 44_100 })).durationMs).toBe(2000);
    expect(processVoice(makeWav({ seconds: 1, rate: 8_000 })).durationMs).toBe(1000);
    expect(processVoice(makeWav({ seconds: 1, streamingHeader: true })).durationMs).toBe(1000);
  });

  it('refuses unreadable, unsupported, silent, too short and too long recordings', () => {
    expect(codeOf(() => processVoice(Buffer.from('not a wav file at all, just some text that is long enough')))).toBe('voice_invalid');
    expect(codeOf(() => processVoice(Buffer.alloc(100)))).toBe('voice_invalid');
    expect(codeOf(() => processVoice(makeWav({ seconds: 1, format: 'pcm24' })))).toBe('voice_unsupported');
    expect(codeOf(() => processVoice(makeWav({ seconds: 1, channels: 3 })))).toBe('voice_unsupported');
    expect(codeOf(() => processVoice(makeWav({ seconds: 1, amplitude: 0 })))).toBe('voice_silent');
    expect(codeOf(() => processVoice(makeWav({ seconds: 0.3 })))).toBe('voice_too_short');
    expect(codeOf(() => processVoice(makeWav({ seconds: 62, rate: 8_000 })))).toBe('voice_too_long');
    // A late stop tap is trimmed to the minute.
    const trimmed = processVoice(makeWav({ seconds: 60.8, rate: 8_000 }));
    expect(trimmed.durationMs).toBe(60_000);
    expect(trimmed.wav.length).toBe(44 + 60 * 16_000 * 2);
  });

  it('parses byte ranges', () => {
    expect(parseRange(undefined, 100)).toBeNull();
    expect(parseRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 });
    expect(parseRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=50-1000', 100)).toEqual({ start: 50, end: 99 });
    expect(parseRange('bytes=100-', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=0-1,5-6', 100)).toBeNull();
  });
});

let t: TestContext;
let n = 0;
let moderator: Person;
beforeAll(async () => {
  t = await createTestContext();
  moderator = await createPerson(t, { city: 'Staffton', location: { lat: 81, lng: 0 } });
  await t.pool.query(`insert into staff_members (user_id, role) values ($1, 'moderator')`, [moderator.userId]);
});
afterAll(async () => {
  await t.close();
});

async function matchedPair() {
  n += 1;
  const where = { city: `Voiceton ${n}`, location: { lat: -40 + n * 3, lng: 100 } };
  const a = await createPerson(t, { ...where, name: 'Ava', gender: 'woman', seekGenders: ['man'] });
  const b = await createPerson(t, { ...where, name: 'Ben', gender: 'man', seekGenders: ['woman'] });
  await t.pool.query(`update photos set moderation_status = 'approved' where user_id = any($1::uuid[])`, [[a.userId, b.userId]]);
  const m = await makeMatch(t, a, b);
  return { a, b, conversationId: m.conversationId, matchId: m.matchId };
}

const say = (p: Person, conversationId: string, body: string) =>
  t.app.inject({
    method: 'POST',
    url: `/v1/conversations/${conversationId}/messages`,
    headers: auth(p.token),
    payload: { clientId: randomUUID(), body },
  });

function sendVoice(p: Person, conversationId: string, opts: { clientId?: string; data?: Buffer; field?: string } = {}) {
  const body = multipartBody(opts.field ?? 'voice', 'voice.wav', 'audio/wav', opts.data ?? makeWav({ seconds: 2, rate: 48_000 }));
  return t.app.inject({
    method: 'POST',
    url: `/v1/conversations/${conversationId}/voice?clientId=${opts.clientId ?? randomUUID()}`,
    headers: { ...auth(p.token), ...body.headers },
    payload: body.payload,
  });
}

const page = async (p: Person, conversationId: string) =>
  json<MessagesPageDto>(await t.app.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/messages`, headers: auth(p.token) }));

const fetchMedia = (url: string, init?: RequestInit) => fetch(url.replace('http://localhost:4000', t.baseUrl), init);

async function storedKeys(conversationId: string): Promise<string[]> {
  const { rows } = await t.pool.query<{ storage_key: string }>(`select storage_key from message_voice where conversation_id = $1`, [
    conversationId,
  ]);
  return rows.map((r) => r.storage_key);
}

describe('voice messages', () => {
  it('can only be sent once the other person has written, then arrive straight away', async () => {
    const { a, b, conversationId } = await matchedPair();
    const early = await sendVoice(a, conversationId);
    expect(early.statusCode).toBe(409);
    expect(json<ApiErrorBody>(early).error.code).toBe('voice_after_reply');
    await say(a, conversationId, 'Hi Ben');
    expect((await sendVoice(a, conversationId)).statusCode).toBe(409);
    await say(b, conversationId, 'Hi Ava');

    const clientId = randomUUID();
    const res = await sendVoice(a, conversationId, { clientId });
    expect(res.statusCode).toBe(201);
    const sent = json<MessageDto>(res);
    expect(sent.kind).toBe('voice');
    expect(sent.body).toBe('');
    expect(sent.voice?.durationMs).toBe(2000);
    expect(sent.voice?.peaks).toHaveLength(VOICE_PEAKS);

    // A retry with the same client ID returns the same message and stores nothing new.
    const again = await sendVoice(a, conversationId, { clientId });
    expect(again.statusCode).toBe(200);
    expect(json<MessageDto>(again).id).toBe(sent.id);
    expect(await storedKeys(conversationId)).toHaveLength(1);

    // The recipient can play it at once, and sees it as the last message.
    const theirs = (await page(b, conversationId)).messages.find((m) => m.id === sent.id)!;
    expect(theirs.voice?.url).toBeTruthy();
    const list = json<ConversationSummaryDto[]>(await t.app.inject({ method: 'GET', url: '/v1/conversations', headers: auth(b.token) }));
    expect(list.find((c) => c.conversationId === conversationId)?.lastMessage?.kind).toBe('voice');

    const file = await fetchMedia(theirs.voice!.url);
    expect(file.status).toBe(200);
    expect(file.headers.get('content-type')).toBe('audio/wav');
    expect(file.headers.get('accept-ranges')).toBe('bytes');
    expect(file.headers.get('x-content-type-options')).toBe('nosniff');
    const bytes = Buffer.from(await file.arrayBuffer());
    expect(bytes.length).toBe(44 + 2 * 16_000 * 2);

    const part = await fetchMedia(theirs.voice!.url, { headers: { range: 'bytes=0-99' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe(`bytes 0-99/${bytes.length}`);
    expect(Buffer.from(await part.arrayBuffer())).toEqual(bytes.subarray(0, 100));
    const beyond = await fetchMedia(theirs.voice!.url, { headers: { range: `bytes=${bytes.length}-` } });
    expect(beyond.status).toBe(416);
  });

  it('respects the recipient’s choice to turn them off', async () => {
    const { a, b, conversationId } = await matchedPair();
    await say(b, conversationId, 'hi');
    expect((await page(a, conversationId)).otherAcceptsVoice).toBe(true);
    const off = await t.app.inject({ method: 'PATCH', url: '/v1/me/privacy', headers: auth(b.token), payload: { voiceMessages: 'off' } });
    expect(off.statusCode).toBe(200);
    expect(json<MeDto>(off).privacy.voiceMessages).toBe('off');
    expect((await page(a, conversationId)).otherAcceptsVoice).toBe(false);
    const res = await sendVoice(a, conversationId);
    expect(res.statusCode).toBe(403);
    expect(json<ApiErrorBody>(res).error.code).toBe('voice_off');
    expect(await storedKeys(conversationId)).toHaveLength(0);
  });

  it('refuses outsiders, other uploads and bad recordings without storing anything', async () => {
    const { a, b, conversationId } = await matchedPair();
    await say(b, conversationId, 'hi');
    const stranger = await createPerson(t, { city: 'Elsewhere', location: { lat: 30, lng: 30 } });
    expect((await sendVoice(stranger, conversationId)).statusCode).toBe(404);
    const plain = await t.app.inject({
      method: 'POST',
      url: `/v1/conversations/${conversationId}/voice?clientId=${randomUUID()}`,
      headers: auth(a.token),
      payload: { voice: 'x' },
    });
    expect(plain.statusCode).toBe(415);
    const wrongField = await sendVoice(a, conversationId, { field: 'photo' });
    expect(json<ApiErrorBody>(wrongField).error.code).toBe('voice_missing');
    const bad = await sendVoice(a, conversationId, { data: Buffer.from('ID3 this is an mp3 pretending to be a wav file......') });
    expect(json<ApiErrorBody>(bad).error.code).toBe('voice_invalid');
    const silent = await sendVoice(a, conversationId, { data: makeWav({ seconds: 2, amplitude: 0 }) });
    expect(json<ApiErrorBody>(silent).error.code).toBe('voice_silent');
    expect(await storedKeys(conversationId)).toHaveLength(0);
    expect((await page(a, conversationId)).messages.filter((m) => m.kind === 'voice')).toHaveLength(0);
  });

  it('deletes the file when the match ends', async () => {
    const { a, b, conversationId, matchId } = await matchedPair();
    await say(b, conversationId, 'hi');
    await sendVoice(a, conversationId);
    const [key] = await storedKeys(conversationId);
    expect(await t.deps.storage.get(key!)).not.toBeNull();
    expect((await t.app.inject({ method: 'DELETE', url: `/v1/matches/${matchId}`, headers: auth(a.token) })).statusCode).toBe(204);
    expect(await t.deps.storage.get(key!)).toBeNull();
  });

  it('keeps a copy as report evidence, and is in the sender’s data export', async () => {
    const { a, b, conversationId } = await matchedPair();
    await say(a, conversationId, 'hi');
    await sendVoice(b, conversationId);

    const exp = json<{ messagesSent: Array<{ kind: string; voice?: { durationMs: number; url: string } }> }>(
      await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(b.token) }),
    );
    const mine = exp.messagesSent.find((m) => m.kind === 'voice')!;
    expect(mine.voice?.durationMs).toBe(2000);
    expect((await fetchMedia(mine.voice!.url)).status).toBe(200);

    const [key] = await storedKeys(conversationId);
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: auth(a.token),
      payload: { userId: b.userId, category: 'harassment', context: 'conversation', details: 'Threatening voice message' },
    });
    expect(res.statusCode).toBe(201);
    // Reporting blocks by default, which removes the conversation and its file...
    expect(await t.deps.storage.get(key!)).toBeNull();
    // ...but the moderator still has a copy.
    const { reportId } = json<{ reportId: string }>(res);
    const detail = json<ReportDetailDto>(
      await t.app.inject({ method: 'GET', url: `/v1/admin/reports/${reportId}`, headers: auth(moderator.token) }),
    );
    expect(detail.messages.map((m) => [m.fromReporter, m.body, m.audioUrl !== null])).toEqual([
      [true, 'hi', false],
      [false, '', true],
    ]);
    const copy = await fetchMedia(detail.messages[1]!.audioUrl!);
    expect(copy.status).toBe(200);
    expect(copy.headers.get('content-type')).toBe('audio/wav');
  });
});

const setVoice = (p: Person, voiceMessages: unknown) =>
  t.app.inject({ method: 'PATCH', url: '/v1/me/privacy', headers: auth(p.token), payload: { voiceMessages } });

const sendPhoto = (p: Person, conversationId: string) => {
  const body = multipartBody('photo', 'photo.jpg', 'image/jpeg', Buffer.from('not checked: refused before the file is read'));
  return t.app.inject({
    method: 'POST',
    url: `/v1/conversations/${conversationId}/images?clientId=${randomUUID()}`,
    headers: { ...auth(p.token), ...body.headers },
    payload: body.payload,
  });
};

const startPlan = (p: Person, conversationId: string) =>
  t.app.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/plans`, headers: auth(p.token), payload: { title: 'Coffee' } });

describe('Voice First', () => {
  it('is one choice of three in the voice setting, and starts as On', async () => {
    const { a } = await matchedPair();
    const me = json<MeDto>(await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(a.token) }));
    expect(me.privacy.voiceMessages).toBe('on');
    const res = await setVoice(a, 'voice_first');
    expect(res.statusCode).toBe(200);
    expect(json<MeDto>(res).privacy.voiceMessages).toBe('voice_first');
    // The old on/off switch values are no longer accepted.
    expect((await setVoice(a, true)).statusCode).toBe(400);
    expect((await setVoice(a, 'loud')).statusCode).toBe(400);
  });

  it('lets a new match send only a voice note of 5 to 60 seconds until they reply', async () => {
    const { a, b, conversationId } = await matchedPair();
    expect((await setVoice(b, 'voice_first')).statusCode).toBe(200);

    const before = await page(a, conversationId);
    expect(before.voiceFirst).toBe(true);
    expect(before.otherAcceptsVoice).toBe(true);
    // Their card says so, before and after matching.
    const list = json<ConversationSummaryDto[]>(await t.app.inject({ method: 'GET', url: '/v1/conversations', headers: auth(a.token) }));
    expect(list.find((c) => c.conversationId === conversationId)?.other.voiceFirst).toBe(true);
    // The person using Voice First isn't held back themselves.
    expect((await page(b, conversationId)).voiceFirst).toBe(false);

    const text = await say(a, conversationId, 'Hi Ben');
    expect(text.statusCode).toBe(409);
    expect(json<ApiErrorBody>(text).error.code).toBe('voice_first');
    expect(json<ApiErrorBody>((await sendPhoto(a, conversationId))).error.code).toBe('photos_after_reply');
    const plan = await startPlan(a, conversationId);
    expect(plan.statusCode).toBe(409);
    expect(json<ApiErrorBody>(plan).error.code).toBe('voice_first');

    const short = await sendVoice(a, conversationId, { data: makeWav({ seconds: 4.5 }) });
    expect(short.statusCode).toBe(400);
    expect(json<ApiErrorBody>(short).error.code).toBe('voice_first_too_short');
    expect(await storedKeys(conversationId)).toHaveLength(0);

    const opener = await sendVoice(a, conversationId, { data: makeWav({ seconds: 6 }) });
    expect(opener.statusCode).toBe(201);
    expect(json<MessageDto>(opener).voice?.durationMs).toBe(6000);
    // Text stays locked until they write back.
    expect((await say(a, conversationId, 'Did you get it?')).statusCode).toBe(409);
    expect((await page(a, conversationId)).voiceFirst).toBe(true);

    // They reply (text is fine for them), and everything unlocks for the sender.
    expect((await say(b, conversationId, 'Loved your voice note')).statusCode).toBe(201);
    expect((await page(a, conversationId)).voiceFirst).toBe(false);
    expect((await say(a, conversationId, 'Great!')).statusCode).toBe(201);
    expect((await sendVoice(a, conversationId, { data: makeWav({ seconds: 2 }) })).statusCode).toBe(201);
    expect((await startPlan(a, conversationId)).statusCode).toBe(201);
  });

  it('works when both use it: the first voice note lets the other reply in text', async () => {
    const { a, b, conversationId } = await matchedPair();
    await setVoice(a, 'voice_first');
    await setVoice(b, 'voice_first');
    expect((await say(a, conversationId, 'hi')).statusCode).toBe(409);
    expect((await say(b, conversationId, 'hi')).statusCode).toBe(409);
    expect((await sendVoice(a, conversationId, { data: makeWav({ seconds: 5 }) })).statusCode).toBe(201);
    expect((await say(b, conversationId, 'Hello!')).statusCode).toBe(201);
    expect((await say(a, conversationId, 'Hello back')).statusCode).toBe(201);
  });

  it('answers a retry of a text sent before it was turned on', async () => {
    const { a, b, conversationId } = await matchedPair();
    const clientId = randomUUID();
    const first = await t.app.inject({
      method: 'POST',
      url: `/v1/conversations/${conversationId}/messages`,
      headers: auth(a.token),
      payload: { clientId, body: 'Hi' },
    });
    expect(first.statusCode).toBe(201);
    await setVoice(b, 'voice_first');
    const retry = await t.app.inject({
      method: 'POST',
      url: `/v1/conversations/${conversationId}/messages`,
      headers: auth(a.token),
      payload: { clientId, body: 'Hi' },
    });
    expect(retry.statusCode).toBe(200);
    expect(json<MessageDto>(retry).id).toBe(json<MessageDto>(first).id);
    expect((await say(a, conversationId, 'Anyone there?')).statusCode).toBe(409);
  });

  it('turning voice notes off lifts it: text works again and voice notes are refused', async () => {
    const { a, b, conversationId } = await matchedPair();
    await setVoice(b, 'voice_first');
    expect((await say(a, conversationId, 'hi')).statusCode).toBe(409);
    await setVoice(b, 'off');
    expect((await page(a, conversationId)).voiceFirst).toBe(false);
    expect((await say(a, conversationId, 'hi')).statusCode).toBe(201);
    expect(json<ApiErrorBody>(await sendVoice(a, conversationId, { data: makeWav({ seconds: 6 }) })).error.code).toBe('voice_off');
  });
});
