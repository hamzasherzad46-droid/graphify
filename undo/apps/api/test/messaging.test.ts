import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REALTIME_PATH, type ConversationSummaryDto, type MessageDto, type MessagesPageDto } from '@undo/shared';
import { auth, createPerson, createTestContext, json, makeMatch, openSocket, sleep, type Person, type TestContext } from './helpers';

let t: TestContext;
let n = 0;
beforeAll(async () => {
  t = await createTestContext();
});
afterAll(async () => {
  await t.close();
});

async function matchedPair(): Promise<{ a: Person; b: Person; conversationId: string }> {
  n += 1;
  const where = { city: `Chatton ${n}`, location: { lat: -40 + n * 3, lng: 30 } };
  const a = await createPerson(t, { ...where, name: 'Ava', gender: 'woman', seekGenders: ['man'] });
  const b = await createPerson(t, { ...where, name: 'Ben', gender: 'man', seekGenders: ['woman'] });
  const m = await makeMatch(t, a, b);
  return { a, b, conversationId: m.conversationId };
}

const send = (p: Person, conversationId: string, body: string, clientId = randomUUID()) =>
  t.app.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/messages`, headers: auth(p.token), payload: { clientId, body } });

const page = async (p: Person, conversationId: string, query = '') =>
  json<MessagesPageDto>(await t.app.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/messages${query}`, headers: auth(p.token) }));

describe('messages', () => {
  it('sends, lists in order, and is idempotent on clientId', async () => {
    const { a, b, conversationId } = await matchedPair();
    const clientId = randomUUID();
    const first = await send(a, conversationId, '  Hi Ben!  ', clientId);
    expect(first.statusCode).toBe(201);
    const retry = await send(a, conversationId, 'Hi Ben!', clientId);
    expect(retry.statusCode).toBe(200);
    expect(json<MessageDto>(retry).id).toBe(json<MessageDto>(first).id);
    await send(b, conversationId, 'Hey Ava');
    const p = await page(a, conversationId);
    expect(p.messages.map((m) => m.body)).toEqual(['Hi Ben!', 'Hey Ava']);
    expect(p.hasMore).toBe(false);
  });

  it('paginates backwards with before=', async () => {
    const { a, conversationId } = await matchedPair();
    for (let i = 1; i <= 5; i++) await send(a, conversationId, `m${i}`);
    const latest = await page(a, conversationId, '?limit=2');
    expect(latest.messages.map((m) => m.body)).toEqual(['m4', 'm5']);
    expect(latest.hasMore).toBe(true);
    const older = await page(a, conversationId, `?limit=2&before=${latest.messages[0]!.id}`);
    expect(older.messages.map((m) => m.body)).toEqual(['m2', 'm3']);
  });

  it('keeps conversations private to their two members', async () => {
    const { conversationId } = await matchedPair();
    const other = await matchedPair();
    const res = await send(other.a, conversationId, 'let me in');
    expect(res.statusCode).toBe(404);
    const read = await t.app.inject({ method: 'GET', url: `/v1/conversations/${conversationId}/messages`, headers: auth(other.a.token) });
    expect(read.statusCode).toBe(404);
    const bad = await t.app.inject({ method: 'GET', url: `/v1/conversations/not-a-uuid/messages`, headers: auth(other.a.token) });
    expect(bad.statusCode).toBe(404);
  });

  it('flags messages that contain links', async () => {
    const { a, conversationId } = await matchedPair();
    expect(json<MessageDto>(await send(a, conversationId, 'see example.com')).hasLink).toBe(true);
    expect(json<MessageDto>(await send(a, conversationId, 'meet at 7.30?')).hasLink).toBe(false);
  });

  it('rejects empty and oversized messages', async () => {
    const { a, conversationId } = await matchedPair();
    expect((await send(a, conversationId, '   ')).statusCode).toBe(400);
    expect((await send(a, conversationId, 'x'.repeat(2001))).statusCode).toBe(400);
  });

  it('counts unread messages and clears them on read', async () => {
    const { a, b, conversationId } = await matchedPair();
    await send(a, conversationId, 'one');
    const last = json<MessageDto>(await send(a, conversationId, 'two'));
    let convos = json<ConversationSummaryDto[]>(await t.app.inject({ method: 'GET', url: '/v1/conversations', headers: auth(b.token) }));
    expect(convos[0]!.unreadCount).toBe(2);
    expect(convos[0]!.lastMessage?.body).toBe('two');
    const res = await t.app.inject({
      method: 'POST',
      url: `/v1/conversations/${conversationId}/read`,
      headers: auth(b.token),
      payload: { upToMessageId: last.id },
    });
    expect(res.statusCode).toBe(204);
    convos = json<ConversationSummaryDto[]>(await t.app.inject({ method: 'GET', url: '/v1/conversations', headers: auth(b.token) }));
    expect(convos[0]!.unreadCount).toBe(0);
    expect((await page(a, conversationId)).otherLastReadMessageId).toBe(last.id);
  });

  it('hides read receipts unless both people have them on', async () => {
    const { a, b, conversationId } = await matchedPair();
    const msg = json<MessageDto>(await send(a, conversationId, 'hello'));
    await t.app.inject({ method: 'PATCH', url: '/v1/me/privacy', headers: auth(b.token), payload: { readReceipts: false } });
    await t.app.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/read`, headers: auth(b.token), payload: { upToMessageId: msg.id } });
    expect((await page(a, conversationId)).otherLastReadMessageId).toBeNull();
    expect((await page(b, conversationId)).otherLastReadMessageId).toBeNull();
  });

  it('adds, changes and removes reactions', async () => {
    const { a, b, conversationId } = await matchedPair();
    const msg = json<MessageDto>(await send(a, conversationId, 'joke'));
    const url = `/v1/conversations/${conversationId}/messages/${msg.id}/reaction`;
    expect((await t.app.inject({ method: 'PUT', url, headers: auth(b.token), payload: { emoji: '😂' } })).statusCode).toBe(204);
    await t.app.inject({ method: 'PUT', url, headers: auth(b.token), payload: { emoji: '🔥' } });
    expect((await page(a, conversationId)).messages[0]!.reactions).toEqual([{ userId: b.userId, emoji: '🔥' }]);
    expect((await t.app.inject({ method: 'PUT', url, headers: auth(b.token), payload: { emoji: '💩' } })).statusCode).toBe(400);
    await t.app.inject({ method: 'PUT', url, headers: auth(b.token), payload: { emoji: null } });
    expect((await page(a, conversationId)).messages[0]!.reactions).toEqual([]);
  });

  it('stops messages to someone who has been suspended', async () => {
    const { a, b, conversationId } = await matchedPair();
    await t.pool.query(`update users set status = 'suspended', suspended_until = now() + interval '1 day' where id = $1`, [b.userId]);
    const res = await send(a, conversationId, 'hello?');
    expect(res.statusCode).toBe(403);
    const fromSuspended = await send(b, conversationId, 'hi');
    expect(fromSuspended.statusCode).toBe(403);
  });
});

describe('realtime', () => {
  it('delivers new messages, reactions and read receipts live', async () => {
    const { a, b, conversationId } = await matchedPair();
    const sockB = await openSocket(t, b.token);
    const sockA = await openSocket(t, a.token);
    const sent = json<MessageDto>(await send(a, conversationId, 'live?'));
    const got = await sockB.waitFor('message.created');
    expect(got.message).toEqual(sent);
    await t.app.inject({
      method: 'PUT',
      url: `/v1/conversations/${conversationId}/messages/${sent.id}/reaction`,
      headers: auth(b.token),
      payload: { emoji: '❤️' },
    });
    expect((await sockA.waitFor('message.reaction')).emoji).toBe('❤️');
    await t.app.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/read`, headers: auth(b.token), payload: { upToMessageId: sent.id } });
    const read = await sockA.waitFor('conversation.read');
    expect(read).toEqual({ type: 'conversation.read', conversationId, userId: b.userId, upToMessageId: sent.id });
    sockA.close();
    sockB.close();
  });

  it('relays typing only when both people allow it', async () => {
    const { a, b, conversationId } = await matchedPair();
    const sockA = await openSocket(t, a.token);
    const sockB = await openSocket(t, b.token);
    sockA.ws.send(JSON.stringify({ type: 'typing', conversationId }));
    expect(await sockB.waitFor('typing')).toEqual({ type: 'typing', conversationId, userId: a.userId });
    await t.app.inject({ method: 'PATCH', url: '/v1/me/privacy', headers: auth(b.token), payload: { typingIndicators: false } });
    await sleep(2100); // typing events are throttled to one every two seconds
    sockA.ws.send(JSON.stringify({ type: 'typing', conversationId }));
    await sleep(300);
    expect(sockB.events.filter((e) => e.type === 'typing')).toHaveLength(0);
    sockA.close();
    sockB.close();
  });

  it('closes sockets that send a bad token, and on logout', async () => {
    const ws = new WebSocket(`${t.baseUrl.replace('http', 'ws')}${REALTIME_PATH}`);
    await new Promise((r) => ws.once('open', r));
    const closed = new Promise<number>((r) => ws.once('close', (code) => r(code)));
    ws.send(JSON.stringify({ type: 'auth', token: 'x'.repeat(43) }));
    expect(await closed).toBe(4401);

    const { a } = await matchedPair();
    const sock = await openSocket(t, a.token);
    await t.app.inject({ method: 'POST', url: '/v1/auth/logout', headers: auth(a.token) });
    expect(await sock.waitFor('session.revoked')).toEqual({ type: 'session.revoked' });
    expect((await sock.closed).code).toBe(4401);
  });

  it('closes sockets that do not authenticate in time', async () => {
    const ws = new WebSocket(`${t.baseUrl.replace('http', 'ws')}${REALTIME_PATH}`);
    const closed = new Promise<number>((r) => ws.once('close', (code) => r(code)));
    expect(await closed).toBe(4408);
  }, 10_000);
});
