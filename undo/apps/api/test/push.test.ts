import { createECDH, createPublicKey, randomBytes, randomUUID, verify, type ECDH } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiErrorBody, CapabilitiesDto, MessageDto, NotificationSettingsDto, PlanDto, PushTestResultDto } from '@undo/shared';
import { isAllowedEndpoint } from '../src/push/routes';
import { inAbout, notificationsSettled, type PushPayload } from '../src/push/notify';
import { clearStalePresence, sendPlanReminders } from '../src/planner/reminders';
import { decryptPayload, fromB64url } from '../src/push/webpush';
import type { PushRequest } from '../src/push/sender';
import {
  auth,
  createPerson,
  createTestContext,
  json,
  makeJpeg,
  makeMatch,
  multipartBody,
  openSocket,
  swipe,
  type Person,
  type TestContext,
} from './helpers';

let t: TestContext;
let n = 0;
beforeAll(async () => {
  t = await createTestContext();
});
afterAll(async () => {
  await t.close();
});

/** A stand-in browser: its own keys, and a subscription on a real push service's address. */
interface Device {
  ua: ECDH;
  secret: Buffer;
  endpoint: string;
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } };
}
function device(host = 'fcm.googleapis.com'): Device {
  const ua = createECDH('prime256v1');
  ua.generateKeys();
  const secret = randomBytes(16);
  const endpoint = `https://${host}/fcm/send/${randomUUID()}`;
  return {
    ua,
    secret,
    endpoint,
    subscription: { endpoint, keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: secret.toString('base64url') } },
  };
}

const subscribe = (p: Person, d: Device) =>
  t.app.inject({ method: 'POST', url: '/v1/push/subscriptions', headers: auth(p.token), payload: d.subscription });

const sentTo = (d: Device): PushRequest[] => t.push.sent.filter((r) => r.endpoint === d.endpoint);
const read = (d: Device, r: PushRequest): PushPayload => JSON.parse(decryptPayload(r.body, d.ua.getPrivateKey(), d.secret).toString());
/** Waits for the next notification to a device and returns what it says. */
async function next(d: Device, count: number): Promise<PushPayload> {
  await expect.poll(() => sentTo(d).length, { timeout: 5000 }).toBe(count);
  return read(d, sentTo(d)[count - 1]!);
}
/** Waits for everything under way, then checks no further notification reached the device. */
async function nothingMore(d: Device, count: number) {
  await notificationsSettled();
  expect(sentTo(d)).toHaveLength(count);
}

async function matchedPair() {
  n += 1;
  const where = { city: `Pushton ${n}`, location: { lat: -60 + n * 3, lng: 140 } };
  const a = await createPerson(t, { ...where, name: 'Ava', gender: 'woman', seekGenders: ['man'] });
  const b = await createPerson(t, { ...where, name: 'Ben', gender: 'man', seekGenders: ['woman'] });
  const m = await makeMatch(t, a, b);
  // The match notification is worked out in the background: let it finish before devices are added.
  await notificationsSettled();
  return { a, b, conversationId: m.conversationId, matchId: m.matchId };
}

const say = (p: Person, conversationId: string, body: string) =>
  t.app.inject({
    method: 'POST',
    url: `/v1/conversations/${conversationId}/messages`,
    headers: auth(p.token),
    payload: { clientId: randomUUID(), body },
  });

const settings = (p: Person, payload: object) =>
  t.app.inject({ method: 'PATCH', url: '/v1/me/notifications', headers: auth(p.token), payload });

describe('push subscriptions', () => {
  it('only sends to the known push services', () => {
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/QGJ0',
      'https://wns2-par02p.notify.windows.com/w/?token=abc',
    ]) {
      expect(isAllowedEndpoint(ok, false)).toBe(true);
    }
    for (const bad of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com:8443/fcm/send/abc',
      'https://evilfcm.googleapis.com/abc',
      'https://fcm.googleapis.com.evil.test/abc',
      'https://notify.windows.com/abc',
      'https://user:pass@fcm.googleapis.com/abc',
      'https://localhost/push',
      'http://127.0.0.1:9000/push',
      'not a url',
    ]) {
      expect(isAllowedEndpoint(bad, false)).toBe(false);
    }
    expect(isAllowedEndpoint('http://127.0.0.1:9000/push', true)).toBe(true);
    expect(isAllowedEndpoint('http://10.0.0.5/push', true)).toBe(false);
  });

  it('saves a device for this session, refuses bad ones, and can be removed', async () => {
    const p = await createPerson(t, { city: 'Subton', location: { lat: 70, lng: 70 } });
    const d = device();
    const empty = json<NotificationSettingsDto>(await t.app.inject({ method: 'GET', url: '/v1/me/notifications', headers: auth(p.token) }));
    expect(empty).toEqual({ messages: true, matches: true, plans: true, previews: false, devices: 0 });

    const elsewhere = await subscribe(p, { ...d, subscription: { ...d.subscription, endpoint: 'https://example.com/push/1' } });
    expect(elsewhere.statusCode).toBe(400);
    expect(json<ApiErrorBody>(elsewhere).error.code).toBe('push_endpoint');
    const badKey = await subscribe(p, {
      ...d,
      subscription: { ...d.subscription, keys: { ...d.subscription.keys, p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString('base64url') } },
    });
    expect(json<ApiErrorBody>(badKey).error.code).toBe('push_keys');
    const shortAuth = await subscribe(p, { ...d, subscription: { ...d.subscription, keys: { ...d.subscription.keys, auth: 'a'.repeat(16) } } });
    expect(json<ApiErrorBody>(shortAuth).error.code).toBe('push_keys');

    expect((await subscribe(p, d)).statusCode).toBe(204);
    expect((await subscribe(p, d)).statusCode).toBe(204);
    const after = json<NotificationSettingsDto>(await t.app.inject({ method: 'GET', url: '/v1/me/notifications', headers: auth(p.token) }));
    expect(after.devices).toBe(1);

    // The test notification goes to this device and reports what the push service said.
    const test = json<PushTestResultDto>(await t.app.inject({ method: 'POST', url: '/v1/push/test', headers: auth(p.token) }));
    expect(test).toEqual({ sent: 1, failed: 0 });
    expect(await next(d, 1)).toEqual({ title: 'UNDO', body: 'Notifications are working on this device.', url: '/settings/notifications', tag: 'test' });
    const req = sentTo(d)[0]!;
    expect(req.headers['content-encoding']).toBe('aes128gcm');
    expect(req.headers.ttl).toBe('600');
    expect(req.headers.urgency).toBe('high');

    // The VAPID token is for this push service, signed with the key the app subscribes with.
    const caps = json<CapabilitiesDto>(await t.app.inject({ method: 'GET', url: '/v1/capabilities' }));
    expect(caps.push).toEqual({ web: true, vapidPublicKey: t.deps.config.push.keys.publicKey });
    const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(req.headers.authorization!)!;
    expect(m[4]).toBe(caps.push.vapidPublicKey);
    expect(JSON.parse(fromB64url(m[2]!).toString()).aud).toBe('https://fcm.googleapis.com');
    const pub = fromB64url(m[4]!);
    const key = createPublicKey({
      key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') },
      format: 'jwk',
    });
    expect(verify('sha256', Buffer.from(`${m[1]}.${m[2]}`), { key, dsaEncoding: 'ieee-p1363' }, fromB64url(m[3]!))).toBe(true);

    expect(
      (await t.app.inject({ method: 'DELETE', url: '/v1/push/subscriptions', headers: auth(p.token), payload: { endpoint: d.endpoint } })).statusCode,
    ).toBe(204);
    const none = await t.app.inject({ method: 'POST', url: '/v1/push/test', headers: auth(p.token) });
    expect(none.statusCode).toBe(409);
    expect(json<ApiErrorBody>(none).error.code).toBe('not_subscribed');
  });

  it('drops a device the push service says is gone, and stops when you sign out', async () => {
    const p = await createPerson(t, { city: 'Goneton', location: { lat: 71, lng: 71 } });
    const gone = device();
    await subscribe(p, gone);
    t.push.status = (r) => (r.endpoint === gone.endpoint ? 410 : 201);
    try {
      const res = json<PushTestResultDto>(await t.app.inject({ method: 'POST', url: '/v1/push/test', headers: auth(p.token) }));
      expect(res).toEqual({ sent: 0, failed: 1 });
      const { rows } = await t.pool.query(`select 1 from push_subscriptions where endpoint = $1`, [gone.endpoint]);
      expect(rows).toHaveLength(0);

      // A temporary failure is counted, not dropped.
      const flaky = device();
      await subscribe(p, flaky);
      t.push.status = 503;
      expect(json<PushTestResultDto>(await t.app.inject({ method: 'POST', url: '/v1/push/test', headers: auth(p.token) }))).toEqual({
        sent: 0,
        failed: 1,
      });
      const kept = await t.pool.query<{ failures: number }>(`select failures from push_subscriptions where endpoint = $1`, [flaky.endpoint]);
      expect(kept.rows[0]?.failures).toBe(1);
    } finally {
      t.push.status = 201;
    }

    expect((await t.app.inject({ method: 'POST', url: '/v1/auth/logout', headers: auth(p.token) })).statusCode).toBeLessThan(300);
    const left = await t.pool.query(
      `select 1 from push_subscriptions ps join sessions s on s.id = ps.session_id where ps.user_id = $1 and s.revoked_at is null`,
      [p.userId],
    );
    expect(left.rows).toHaveLength(0);
    // The signed-out device's address is then forgotten altogether.
    expect((await t.pool.query(`select 1 from push_subscriptions where user_id = $1`, [p.userId])).rows).toHaveLength(1);
    await clearStalePresence(t);
    expect((await t.pool.query(`select 1 from push_subscriptions where user_id = $1`, [p.userId])).rows).toHaveLength(0);
  });
});

describe('notifications', () => {
  it('tell you about a new message discreetly, or with the text if you choose', async () => {
    const { a, b, conversationId } = await matchedPair();
    const phone = device();
    await subscribe(b, phone);

    await say(a, conversationId, 'Are you free on Saturday?');
    expect(await next(phone, 1)).toEqual({
      title: 'UNDO',
      body: 'You have a new message',
      url: `/chat/${conversationId}`,
      tag: `chat-${conversationId}`,
    });

    // Ava's own message doesn't notify Ava.
    const hers = device();
    await subscribe(a, hers);
    await say(a, conversationId, 'Or Sunday?');
    await next(phone, 2);
    await nothingMore(hers, 0);

    const on = json<NotificationSettingsDto>(await settings(b, { previews: true }));
    expect(on).toMatchObject({ previews: true, messages: true, devices: 1 });
    await say(a, conversationId, 'x'.repeat(300));
    const long = await next(phone, 3);
    expect(long.title).toBe('Ava');
    expect(long.body).toHaveLength(140);
    expect(long.body.endsWith('…')).toBe(true);

    const photo = multipartBody('photo', 'p.jpg', 'image/jpeg', await makeJpeg());
    await say(b, conversationId, 'hi');
    await next(hers, 1);
    const sent = await t.app.inject({
      method: 'POST',
      url: `/v1/conversations/${conversationId}/images?clientId=${randomUUID()}`,
      headers: { ...auth(a.token), ...photo.headers },
      payload: photo.payload,
    });
    expect(json<MessageDto>(sent).image?.status).toBe('approved');
    expect((await next(phone, 4)).body).toBe('Sent a photo');

    await settings(b, { messages: false });
    await say(a, conversationId, 'Hello?');
    await nothingMore(phone, 4);
    expect((await settings(b, {})).statusCode).toBe(400);
  });

  it('aren’t sent while the app is on screen', async () => {
    const { a, b, conversationId } = await matchedPair();
    const phone = device();
    await subscribe(b, phone);
    const socket = await openSocket(t, b.token);
    try {
      socket.ws.send(JSON.stringify({ type: 'presence', visible: true }));
      await expect
        .poll(async () => (await t.pool.query(`select 1 from realtime_presence where user_id = $1 and visible`, [b.userId])).rows.length, { timeout: 5000 })
        .toBe(1);
      await say(a, conversationId, 'You there?');
      await socket.waitFor('message.created');
      await nothingMore(phone, 0);

      socket.ws.send(JSON.stringify({ type: 'presence', visible: false }));
      await expect
        .poll(async () => (await t.pool.query(`select 1 from realtime_presence where user_id = $1 and visible`, [b.userId])).rows.length, { timeout: 5000 })
        .toBe(0);
      await say(a, conversationId, 'Now?');
      await next(phone, 1);
    } finally {
      socket.close();
    }
    await expect
      .poll(async () => (await t.pool.query(`select 1 from realtime_presence where user_id = $1`, [b.userId])).rows.length, { timeout: 5000 })
      .toBe(0);
  });

  it('tell the person who liked first about a match', async () => {
    n += 1;
    const where = { city: `Pushton ${n}`, location: { lat: -60 + n * 3, lng: 140 } };
    const a = await createPerson(t, { ...where, name: 'Ava', gender: 'woman', seekGenders: ['man'] });
    const b = await createPerson(t, { ...where, name: 'Ben', gender: 'man', seekGenders: ['woman'] });
    const ava = device();
    const ben = device();
    await subscribe(a, ava);
    await subscribe(b, ben);
    await settings(a, { previews: true });
    await swipe(t, a, b, 'like');
    await nothingMore(ava, 0);
    const res = await swipe(t, b, a, 'like');
    const conversationId = json<{ match: { conversationId: string } }>(res).match.conversationId;
    expect(await next(ava, 1)).toEqual({
      title: 'It’s a match',
      body: 'You and Ben like each other. Say hello.',
      url: `/chat/${conversationId}`,
      tag: `match-${conversationId}`,
    });
    await nothingMore(ben, 0);
  });

  it('tell the other person about plan changes, and remind both of you once', async () => {
    const { a, b, conversationId } = await matchedPair();
    const ava = device();
    const ben = device();
    await subscribe(a, ava);
    await subscribe(b, ben);
    await settings(b, { previews: true });

    const plan = json<PlanDto>(
      await t.app.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/plans`, headers: auth(a.token), payload: { title: 'Friday' } }),
    );
    expect(await next(ben, 1)).toEqual({ title: 'Plans', body: 'Ava started a plan: Friday', url: `/plan/${plan.id}`, tag: `plan-${plan.id}` });
    const startsAt = new Date(Date.now() + 90 * 60_000).toISOString();
    const withIdea = json<PlanDto>(
      await t.app.inject({
        method: 'POST',
        url: `/v1/plans/${plan.id}/ideas`,
        headers: auth(a.token),
        payload: { title: 'Pizza', place: 'Slice, High St', startsAt },
      }),
    );
    expect((await next(ben, 2)).body).toBe('Ava suggested Pizza. Yes or no?');
    const ideaId = withIdea.ideas[0]!.id;
    // Votes don't notify.
    await t.app.inject({ method: 'PUT', url: `/v1/plans/${plan.id}/ideas/${ideaId}/vote`, headers: auth(b.token), payload: { vote: 'yes' } });
    await nothingMore(ava, 0);
    await t.app.inject({ method: 'POST', url: `/v1/plans/${plan.id}/confirm`, headers: auth(b.token), payload: { ideaId } });
    expect(await next(ava, 1)).toEqual({ title: 'UNDO', body: 'A plan was confirmed', url: `/plan/${plan.id}`, tag: `plan-${plan.id}` });

    // The reminder goes to both, even with the app open, and only once.
    const socket = await openSocket(t, a.token);
    try {
      socket.ws.send(JSON.stringify({ type: 'presence', visible: true }));
      await expect
        .poll(async () => (await t.pool.query(`select 1 from realtime_presence where user_id = $1 and visible`, [a.userId])).rows.length, { timeout: 5000 })
        .toBe(1);
      expect(await sendPlanReminders(t.deps)).toBe(1);
      const forAva = await next(ava, 2);
      expect(forAva).toMatchObject({ title: 'UNDO', url: `/plan/${plan.id}`, tag: `reminder-${plan.id}` });
      expect(forAva.body).toMatch(/^You have a plan in 1 hour (25|30) minutes$/);
      const forBen = await next(ben, 3);
      expect(forBen.title).toBe('Pizza with Ava');
      expect(forBen.body).toMatch(/^Starts in 1 hour (25|30) minutes\. Meet somewhere public/);
      expect(sentTo(ben)[2]!.headers.urgency).toBe('high');
      expect(await sendPlanReminders(t.deps)).toBe(0);
    } finally {
      socket.close();
    }

    // Changing plans and confirming again brings a new reminder.
    await t.app.inject({ method: 'POST', url: `/v1/plans/${plan.id}/reopen`, headers: auth(a.token) });
    expect((await next(ben, 4)).body).toBe('Ava wants to change plans: Friday');
    await t.app.inject({ method: 'POST', url: `/v1/plans/${plan.id}/confirm`, headers: auth(a.token), payload: { ideaId } });
    expect((await next(ben, 5)).title).toBe('It’s a plan');
    expect(await sendPlanReminders(t.deps)).toBe(1);
    expect((await next(ava, 3)).tag).toBe(`reminder-${plan.id}`);
    expect((await next(ben, 6)).tag).toBe(`reminder-${plan.id}`);
    await t.app.inject({ method: 'POST', url: `/v1/plans/${plan.id}/cancel`, headers: auth(b.token) });
    expect((await next(ava, 4)).body).toBe('There’s an update to a plan');
  });

  it('aren’t sent for plans too far ahead, or to people who turned plans off', async () => {
    const { a, b, conversationId } = await matchedPair();
    const ben = device();
    await subscribe(b, ben);
    await settings(b, { plans: false });
    const plan = json<PlanDto>(
      await t.app.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/plans`, headers: auth(a.token), payload: { title: 'Later' } }),
    );
    const idea = json<PlanDto>(
      await t.app.inject({
        method: 'POST',
        url: `/v1/plans/${plan.id}/ideas`,
        headers: auth(a.token),
        payload: { title: 'Walk', startsAt: new Date(Date.now() + 5 * 3600_000).toISOString() },
      }),
    ).ideas[0]!;
    await t.app.inject({ method: 'PUT', url: `/v1/plans/${plan.id}/ideas/${idea.id}/vote`, headers: auth(b.token), payload: { vote: 'yes' } });
    await t.app.inject({ method: 'POST', url: `/v1/plans/${plan.id}/confirm`, headers: auth(b.token), payload: { ideaId: idea.id } });
    expect(await sendPlanReminders(t.deps)).toBe(0);
    await nothingMore(ben, 0);
  });

  it('are in the data export without the device’s address or keys', async () => {
    const p = await createPerson(t, { city: 'Exportton', location: { lat: 72, lng: 72 } });
    const d = device();
    await subscribe(p, d);
    await settings(p, { matches: false });
    const exp = json<{ notificationSettings: Record<string, unknown>; notificationDevices: Array<Record<string, unknown>> }>(
      await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(p.token) }),
    );
    expect(exp.notificationSettings).toMatchObject({ messages: true, matches: false, plans: true, previews: false });
    expect(exp.notificationDevices).toHaveLength(1);
    expect(exp.notificationDevices[0]!.push_service).toBe('fcm.googleapis.com');
    expect(JSON.stringify(exp)).not.toContain(d.endpoint);
    expect(JSON.stringify(exp)).not.toContain(d.subscription.keys.p256dh);
  });

  it('describe how long until a plan', () => {
    expect(inAbout(2 * 3600_000)).toBe('2 hours');
    expect(inAbout(3600_000 + 31 * 60_000)).toBe('1 hour 30 minutes');
    expect(inAbout(44 * 60_000)).toBe('45 minutes');
    expect(inAbout(60_000)).toBe('5 minutes');
  });
});
