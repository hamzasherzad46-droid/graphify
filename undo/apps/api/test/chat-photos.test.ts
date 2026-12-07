import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { decryptPayload } from '../src/push/webpush';
import { notificationsSettled } from '../src/push/notify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  ApiErrorBody,
  ConversationSummaryDto,
  MessageDto,
  MessagesPageDto,
  PendingChatPhotoDto,
  ReportDetailDto,
} from '@undo/shared';
import {
  auth,
  createPerson,
  createTestContext,
  json,
  makeJpeg,
  makeMatch,
  multipartBody,
  openSocket,
  type Person,
  type TestContext,
} from './helpers';

let t: TestContext;
let n = 0;
let moderator: Person;
beforeAll(async () => {
  t = await createTestContext();
  moderator = await createPerson(t, { city: 'Staffton', location: { lat: 80, lng: 0 } });
  await t.pool.query(`insert into staff_members (user_id, role) values ($1, 'moderator')`, [moderator.userId]);
});
afterAll(async () => {
  await t.close();
});

async function matchedPair(ctx: TestContext = t) {
  n += 1;
  const where = { city: `Pictown ${n}`, location: { lat: -50 + n * 3, lng: 60 } };
  const a = await createPerson(ctx, { ...where, name: 'Ava', gender: 'woman', seekGenders: ['man'] });
  const b = await createPerson(ctx, { ...where, name: 'Ben', gender: 'man', seekGenders: ['woman'] });
  // With manual moderation, profile photos must be approved before the two can match.
  await ctx.pool.query(`update photos set moderation_status = 'approved' where user_id = any($1::uuid[])`, [[a.userId, b.userId]]);
  const m = await makeMatch(ctx, a, b);
  return { a, b, conversationId: m.conversationId, matchId: m.matchId };
}

const say = (ctx: TestContext, p: Person, conversationId: string, body: string) =>
  ctx.app.inject({
    method: 'POST',
    url: `/v1/conversations/${conversationId}/messages`,
    headers: auth(p.token),
    payload: { clientId: randomUUID(), body },
  });

async function sendPhoto(ctx: TestContext, p: Person, conversationId: string, opts: { clientId?: string; data?: Buffer } = {}) {
  const body = multipartBody('photo', 'photo.jpg', 'image/jpeg', opts.data ?? (await makeJpeg({ withGps: true })));
  return ctx.app.inject({
    method: 'POST',
    url: `/v1/conversations/${conversationId}/images?clientId=${opts.clientId ?? randomUUID()}`,
    headers: { ...auth(p.token), ...body.headers },
    payload: body.payload,
  });
}

const messages = async (ctx: TestContext, p: Person, conversationId: string) =>
  json<MessagesPageDto>(
    await ctx.app.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/messages`, headers: auth(p.token) }),
  ).messages;

const fetchMedia = (ctx: TestContext, url: string) => fetch(url.replace('http://localhost:4000', ctx.baseUrl));

async function storedKeys(ctx: TestContext, conversationId: string): Promise<string[]> {
  const { rows } = await ctx.pool.query<{ storage_key: string; preview_key: string }>(
    `select storage_key, preview_key from message_images where conversation_id = $1`,
    [conversationId],
  );
  return rows.flatMap((r) => [r.storage_key, r.preview_key]);
}

describe('photos in chat', () => {
  it('can only be sent once the other person has written', async () => {
    const { a, b, conversationId } = await matchedPair();
    const early = await sendPhoto(t, a, conversationId);
    expect(early.statusCode).toBe(409);
    expect(json<ApiErrorBody>(early).error.code).toBe('photos_after_reply');
    // Writing yourself does not count; the other person has to reply.
    await say(t, a, conversationId, 'Hi Ben');
    expect((await sendPhoto(t, a, conversationId)).statusCode).toBe(409);
    await say(t, b, conversationId, 'Hi Ava');
    expect((await sendPhoto(t, a, conversationId)).statusCode).toBe(201);
  });

  it('arrives re-encoded without metadata, with a tiny blurred preview, and is idempotent', async () => {
    const { a, b, conversationId } = await matchedPair();
    await say(t, b, conversationId, 'Send me the view!');
    const sockB = await openSocket(t, b.token);
    const clientId = randomUUID();
    const res = await sendPhoto(t, a, conversationId, { clientId });
    expect(res.statusCode).toBe(201);
    const sent = json<MessageDto>(res);
    expect(sent.kind).toBe('image');
    expect(sent.body).toBe('');
    expect(sent.image).toMatchObject({ status: 'approved', width: 800, height: 1000, rejectionReason: null });

    // The recipient is told straight away, with their own links.
    const event = await sockB.waitFor('message.created');
    sockB.close();
    expect(event.message.id).toBe(sent.id);
    expect(event.message.image?.url).toBeTruthy();

    const full = await fetchMedia(t, event.message.image!.url!);
    expect(full.status).toBe(200);
    const meta = await sharp(Buffer.from(await full.arrayBuffer())).metadata();
    expect(meta.exif).toBeUndefined();
    const preview = await fetchMedia(t, event.message.image!.previewUrl!);
    const pmeta = await sharp(Buffer.from(await preview.arrayBuffer())).metadata();
    expect(Math.max(pmeta.width!, pmeta.height!)).toBeLessThanOrEqual(24);

    const retry = await sendPhoto(t, a, conversationId, { clientId });
    expect(retry.statusCode).toBe(200);
    expect(json<MessageDto>(retry).id).toBe(sent.id);
    expect(await storedKeys(t, conversationId)).toHaveLength(2);

    const convos = json<ConversationSummaryDto[]>(await t.app.inject({ method: 'GET', url: '/v1/conversations', headers: auth(b.token) }));
    const convo = convos.find((c) => c.conversationId === conversationId)!;
    expect(convo.lastMessage?.kind).toBe('image');
    expect(convo.unreadCount).toBe(1);
    expect((await messages(t, b, conversationId)).map((m) => m.kind)).toEqual(['text', 'image']);
  });

  it('refuses outsiders, other fields and files that are not photos', async () => {
    const { b, conversationId } = await matchedPair();
    const other = await matchedPair();
    expect((await sendPhoto(t, other.a, conversationId)).statusCode).toBe(404);

    await say(t, other.b, other.conversationId, 'hello');
    const notImage = multipartBody('photo', 'a.jpg', 'image/jpeg', Buffer.from('definitely not an image'));
    const bad = await t.app.inject({
      method: 'POST',
      url: `/v1/conversations/${other.conversationId}/images?clientId=${randomUUID()}`,
      headers: { ...auth(other.a.token), ...notImage.headers },
      payload: notImage.payload,
    });
    expect(bad.statusCode).toBe(415);
    const wrongField = multipartBody('file', 'a.jpg', 'image/jpeg', await makeJpeg());
    const wf = await t.app.inject({
      method: 'POST',
      url: `/v1/conversations/${other.conversationId}/images?clientId=${randomUUID()}`,
      headers: { ...auth(other.a.token), ...wrongField.headers },
      payload: wrongField.payload,
    });
    expect(wf.statusCode).toBe(400);
    const noClient = await t.app.inject({
      method: 'POST',
      url: `/v1/conversations/${other.conversationId}/images`,
      headers: auth(other.a.token),
    });
    expect(noClient.statusCode).toBe(400);
    // Nothing half-stored.
    expect(await storedKeys(t, other.conversationId)).toHaveLength(0);
    expect(b).toBeDefined();
  });

  it('deletes the files when the match ends', async () => {
    const { a, b, conversationId, matchId } = await matchedPair();
    await say(t, b, conversationId, 'hi');
    await sendPhoto(t, a, conversationId);
    const keys = await storedKeys(t, conversationId);
    expect(keys).toHaveLength(2);
    for (const k of keys) expect(await t.deps.storage.get(k)).not.toBeNull();

    const res = await t.app.inject({ method: 'DELETE', url: `/v1/matches/${matchId}`, headers: auth(a.token) });
    expect(res.statusCode).toBe(204);
    for (const k of keys) expect(await t.deps.storage.get(k)).toBeNull();
    const { rows } = await t.pool.query(`select count(*)::int as n from media_deletions where storage_key = any($1)`, [keys]);
    expect(rows[0].n).toBe(0);
  });

  it('deletes the files when either person deletes their account', async () => {
    const { a, b, conversationId } = await matchedPair();
    await say(t, a, conversationId, 'hi');
    await sendPhoto(t, b, conversationId);
    const keys = await storedKeys(t, conversationId);
    const res = await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: auth(a.token), payload: { password: a.password } });
    expect(res.statusCode).toBe(204);
    for (const k of keys) expect(await t.deps.storage.get(k)).toBeNull();
  });

  it('keeps a copy as report evidence after the block removes the originals', async () => {
    const { a, b, conversationId } = await matchedPair();
    await say(t, a, conversationId, 'hi');
    await sendPhoto(t, b, conversationId);
    const keys = await storedKeys(t, conversationId);
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: auth(a.token),
      payload: { userId: b.userId, category: 'sexual_content', context: 'conversation', details: 'Sent me an unwanted photo' },
    });
    expect(res.statusCode).toBe(201);
    for (const k of keys) expect(await t.deps.storage.get(k)).toBeNull();

    const { reportId } = json<{ reportId: string }>(res);
    const detail = json<ReportDetailDto>(
      await t.app.inject({ method: 'GET', url: `/v1/admin/reports/${reportId}`, headers: auth(moderator.token) }),
    );
    expect(detail.messages.map((m) => [m.fromReporter, m.body, m.imageUrl !== null])).toEqual([
      [true, 'hi', false],
      [false, '', true],
    ]);
    const copy = await fetchMedia(t, detail.messages[1]!.imageUrl!);
    expect(copy.status).toBe(200);
  });

  it('is in the sender’s data export, with a link', async () => {
    const { a, b, conversationId } = await matchedPair();
    await say(t, b, conversationId, 'hi');
    await sendPhoto(t, a, conversationId);
    const exp = json<{ messagesSent: Array<{ kind: string; photo?: { status: string; url: string } }> }>(
      await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(a.token) }),
    );
    const photo = exp.messagesSent.find((m) => m.kind === 'image')!;
    expect(photo.photo?.status).toBe('approved');
    expect((await fetchMedia(t, photo.photo!.url)).status).toBe(200);
  });
});

describe('demo accounts on a test copy', () => {
  it('say hello when they match, so photos can be tried alone', async () => {
    const demo = await createTestContext({ demoAccountsLikeBack: true });
    try {
      const where = { city: 'Demoville', location: { lat: 70, lng: 70 } };
      const me = await createPerson(demo, { ...where, gender: 'woman', seekGenders: ['man'] });
      const bot = await createPerson(demo, { ...where, name: 'Dan', gender: 'man', seekGenders: ['woman'] });
      await demo.pool.query(`update users set email = $2 where id = $1`, [bot.userId, `demo91.dan.${Date.now()}@undo.test`]);
      const res = await demo.app.inject({ method: 'POST', url: '/v1/swipes', headers: auth(me.token), payload: { targetId: bot.userId, action: 'like' } });
      const match = json<{ match: { conversationId: string } }>(res).match;
      const msgs = await messages(demo, me, match.conversationId);
      expect(msgs).toHaveLength(1);
      expect(msgs[0]).toMatchObject({ senderId: bot.userId, kind: 'text' });
      expect(msgs[0]!.body).toMatch(/demo account/);
      expect((await sendPhoto(demo, me, match.conversationId)).statusCode).toBe(201);
    } finally {
      await demo.close();
    }
  });
});

describe('chat photo moderation', () => {
  let manual: TestContext;
  let mod: Person;
  beforeAll(async () => {
    manual = await createTestContext({ photoModeration: 'manual' });
    mod = await createPerson(manual, { city: 'Elsewhere', location: { lat: -80, lng: 10 } });
    await manual.pool.query(`insert into staff_members (user_id, role) values ($1, 'moderator')`, [mod.userId]);
  });
  afterAll(async () => {
    await manual.close();
  });

  const decide = (messageId: string, payload: object, who: Person = mod) =>
    manual.app.inject({
      method: 'POST',
      url: `/v1/admin/chat-photos/${messageId}/decision`,
      headers: auth(who.token),
      payload,
    });

  it('waits for a moderator before the recipient can open it', async () => {
    const { a, b, conversationId } = await matchedPair(manual);
    await say(manual, b, conversationId, 'hi');
    const sent = json<MessageDto>(await sendPhoto(manual, a, conversationId));
    // The sender can see their own photo while it is checked.
    expect(sent.image).toMatchObject({ status: 'pending', previewUrl: null });
    expect(sent.image?.url).toBeTruthy();
    // The recipient knows a photo is coming, but gets no link to it.
    const theirs = (await messages(manual, b, conversationId)).find((m) => m.id === sent.id)!;
    expect(theirs.image).toMatchObject({ status: 'pending', url: null, previewUrl: null });

    expect((await manual.app.inject({ method: 'GET', url: '/v1/admin/chat-photos', headers: auth(b.token) })).statusCode).toBe(403);
    const queue = json<PendingChatPhotoDto[]>(
      await manual.app.inject({ method: 'GET', url: '/v1/admin/chat-photos', headers: auth(mod.token) }),
    );
    const item = queue.find((q) => q.messageId === sent.id)!;
    expect(item).toMatchObject({ conversationId, senderId: a.userId, senderName: 'Ava' });
    expect((await fetchMedia(manual, item.url)).status).toBe(200);

    expect((await decide(sent.id, { decision: 'approve' }, b)).statusCode).toBe(403);
    const sockA = await openSocket(manual, a.token);
    const sockB = await openSocket(manual, b.token);
    const ok = await decide(sent.id, { decision: 'approve' });
    expect(ok.statusCode).toBe(200);
    const forB = await sockB.waitFor('message.updated');
    const forA = await sockA.waitFor('message.updated');
    sockA.close();
    sockB.close();
    expect(forB.message.image).toMatchObject({ status: 'approved' });
    expect(forB.message.image?.url).toBeTruthy();
    expect(forB.message.image?.previewUrl).toBeTruthy();
    expect(forA.message.image?.status).toBe('approved');

    // Decided once only.
    expect((await decide(sent.id, { decision: 'reject', reason: 'too late' })).statusCode).toBe(404);
    const { rows } = await manual.pool.query(
      `select action, target_user_id from moderation_actions where message_id = $1`,
      [sent.id],
    );
    expect(rows).toEqual([{ action: 'approve_chat_photo', target_user_id: a.userId }]);
  });

  it('tells only the sender why a photo was not delivered', async () => {
    const { a, b, conversationId } = await matchedPair(manual);
    await say(manual, b, conversationId, 'hi');
    const sent = json<MessageDto>(await sendPhoto(manual, a, conversationId));
    expect((await decide(sent.id, { decision: 'reject' })).statusCode).toBe(400);
    expect((await decide(sent.id, { decision: 'reject', reason: 'Nudity is not allowed' })).statusCode).toBe(200);

    const mine = (await messages(manual, a, conversationId)).find((m) => m.id === sent.id)!;
    expect(mine.image).toMatchObject({ status: 'rejected', url: null, previewUrl: null, rejectionReason: 'Nudity is not allowed' });
    const theirs = (await messages(manual, b, conversationId)).find((m) => m.id === sent.id)!;
    expect(theirs.image).toMatchObject({ status: 'rejected', url: null, previewUrl: null, rejectionReason: null });
    // The files are kept (they may be evidence) until the conversation itself is removed.
    expect(await storedKeys(manual, conversationId)).toHaveLength(2);
  });

  it('rejects malformed message IDs', async () => {
    expect((await decide('abc', { decision: 'approve' })).statusCode).toBe(404);
    expect((await decide('999999999', { decision: 'approve' })).statusCode).toBe(404);
  });

  it('notifies the recipient only once the photo is approved', async () => {
    const { a, b, conversationId } = await matchedPair(manual);
    await say(manual, b, conversationId, 'hi');
    const ua = createECDH('prime256v1');
    ua.generateKeys();
    const secret = randomBytes(16);
    const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
    const sub = await manual.app.inject({
      method: 'POST',
      url: '/v1/push/subscriptions',
      headers: auth(b.token),
      payload: { endpoint, keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: secret.toString('base64url') } },
    });
    expect(sub.statusCode).toBe(204);
    const toBen = () => manual.push.sent.filter((r) => r.endpoint === endpoint);

    const sent = json<MessageDto>(await sendPhoto(manual, a, conversationId));
    await notificationsSettled();
    expect(toBen()).toHaveLength(0);
    expect((await decide(sent.id, { decision: 'approve' })).statusCode).toBe(200);
    await expect.poll(() => toBen().length).toBe(1);
    expect(JSON.parse(decryptPayload(toBen()[0]!.body, ua.getPrivateKey(), secret).toString())).toMatchObject({
      body: 'You have a new message',
      url: `/chat/${conversationId}`,
    });

    // A rejected photo never reaches them, so they aren't told about it.
    const second = json<MessageDto>(await sendPhoto(manual, a, conversationId));
    await decide(second.id, { decision: 'reject', reason: 'nudity' });
    await notificationsSettled();
    expect(toBen()).toHaveLength(1);
  });
});
