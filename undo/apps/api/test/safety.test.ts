import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiErrorBody, BlockedUserDto, ConversationSummaryDto, MeDto, ReportDetailDto, ReportSummaryDto } from '@undo/shared';
import { auth, createPerson, createTestContext, discover, dobForAge, json, makeMatch, openSocket, register, type Person, type TestContext } from './helpers';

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

async function matchedPair() {
  n += 1;
  const where = { city: `Safeton ${n}`, location: { lat: -30 + n * 3, lng: 40 } };
  const a = await createPerson(t, { ...where, name: 'Ava', gender: 'woman', seekGenders: ['man'] });
  const b = await createPerson(t, { ...where, name: 'Ben', gender: 'man', seekGenders: ['woman'] });
  const m = await makeMatch(t, a, b);
  return { a, b, match: m };
}

const say = (p: Person, conversationId: string, body: string) =>
  t.app.inject({ method: 'POST', url: `/v1/conversations/${conversationId}/messages`, headers: auth(p.token), payload: { clientId: randomUUID(), body } });

const report = (p: Person, target: Person, extra: Record<string, unknown> = {}) =>
  t.app.inject({
    method: 'POST',
    url: '/v1/reports',
    headers: auth(p.token),
    payload: { userId: target.userId, category: 'harassment', context: 'conversation', details: 'Kept insulting me', ...extra },
  });

describe('blocking', () => {
  it('removes the match silently and lists the block', async () => {
    const { a, b, match } = await matchedPair();
    const sockB = await openSocket(t, b.token);
    const res = await t.app.inject({ method: 'POST', url: '/v1/blocks', headers: auth(a.token), payload: { userId: b.userId } });
    expect(res.statusCode).toBe(204);
    expect((await sockB.waitFor('match.removed')).matchId).toBe(match.matchId);
    sockB.close();
    const blocks = json<BlockedUserDto[]>(await t.app.inject({ method: 'GET', url: '/v1/blocks', headers: auth(a.token) }));
    expect(blocks.map((x) => x.userId)).toEqual([b.userId]);
    expect(blocks[0]!.displayName).toBe('Ben');
    const unblock = await t.app.inject({ method: 'DELETE', url: `/v1/blocks/${b.userId}`, headers: auth(a.token) });
    expect(unblock.statusCode).toBe(204);
    // Unblocking does not restore the match.
    const convos = json<ConversationSummaryDto[]>(await t.app.inject({ method: 'GET', url: '/v1/conversations', headers: auth(a.token) }));
    expect(convos).toHaveLength(0);
  });

  it('cannot block yourself', async () => {
    const { a } = await matchedPair();
    const res = await t.app.inject({ method: 'POST', url: '/v1/blocks', headers: auth(a.token), payload: { userId: a.userId } });
    expect(res.statusCode).toBe(400);
  });
});

describe('reports', () => {
  it('keeps evidence after the conversation is gone, and blocks by default', async () => {
    const { a, b, match } = await matchedPair();
    await say(b, match.conversationId, 'you are awful');
    await say(a, match.conversationId, 'please stop');
    const res = await report(a, b);
    expect(res.statusCode).toBe(201);
    const { reportId } = json<{ reportId: string }>(res);
    expect(t.mailer.lastTo(a.email)?.subject).toBe('We received your report');

    // The block removed the match and its messages...
    const { rows } = await t.pool.query(`select count(*)::int as n from messages where conversation_id = $1`, [match.conversationId]);
    expect(rows[0].n).toBe(0);
    // ...and the reported person then deletes their account.
    await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: auth(b.token), payload: { password: b.password } });

    const detail = json<ReportDetailDto>(
      await t.app.inject({ method: 'GET', url: `/v1/admin/reports/${reportId}`, headers: auth(moderator.token) }),
    );
    expect(detail.priority).toBe(3);
    expect(detail.reportedUserId).toBeNull();
    expect(detail.snapshot.displayName).toBe('Ben');
    expect(detail.messages.map((m) => [m.fromReporter, m.body])).toEqual([
      [false, 'you are awful'],
      [true, 'please stop'],
    ]);
    expect(detail.snapshot.photos).toHaveLength(1);
    const photo = await fetch(detail.snapshot.photos[0]!.url.replace('http://localhost:4000', t.baseUrl));
    expect(photo.status).toBe(200);
  });

  it('notifies staff immediately about priority 1 reports', async () => {
    const { a, b } = await matchedPair();
    await report(a, b, { category: 'underage', details: 'Said they are 15' });
    expect(t.mailer.lastTo(moderator.email)?.subject).toMatch(/Priority 1 report: underage/);
  });

  it('lets suspended people still block and report', async () => {
    const { a, b } = await matchedPair();
    await t.pool.query(`update users set status = 'suspended', suspended_until = now() + interval '1 day' where id = $1`, [a.userId]);
    expect((await report(a, b, { alsoBlock: false })).statusCode).toBe(201);
  });
});

describe('moderation', () => {
  it('is for staff only', async () => {
    const { a } = await matchedPair();
    const res = await t.app.inject({ method: 'GET', url: '/v1/admin/reports', headers: auth(a.token) });
    expect(res.statusCode).toBe(403);
  });

  it('lists open reports by priority', async () => {
    const { a, b } = await matchedPair();
    await report(a, b, { category: 'spam', alsoBlock: false });
    await report(a, b, { category: 'threats_violence', alsoBlock: false });
    const list = json<ReportSummaryDto[]>(await t.app.inject({ method: 'GET', url: '/v1/admin/reports', headers: auth(moderator.token) }));
    const priorities = list.map((r) => r.priority);
    expect([...priorities].sort()).toEqual(priorities);
  });

  it('a ban signs the person out everywhere, removes their matches and blocks re-registration', async () => {
    const { a, b } = await matchedPair();
    const c = await createPerson(t, { city: `Safeton ${n}`, location: { lat: -30 + n * 3, lng: 40 }, gender: 'woman', seekGenders: ['man'] });
    await makeMatch(t, c, b);
    const sockB = await openSocket(t, b.token);
    const { reportId } = json<{ reportId: string }>(await report(a, b));
    const res = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/reports/${reportId}/resolve`,
      headers: auth(moderator.token),
      payload: { action: 'ban', reason: 'Repeated harassment' },
    });
    expect(res.statusCode).toBe(200);
    expect(await sockB.waitFor('session.revoked')).toBeTruthy();
    expect((await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(b.token) })).statusCode).toBe(401);
    const login = await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: b.email, password: b.password } });
    expect(login.statusCode).toBe(403);
    const again = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { email: b.email.toUpperCase(), password: 'some long password', dateOfBirth: dobForAge(30), acceptTerms: true },
    });
    // The account still exists, so this is a conflict; after deletion it would be "registration_blocked".
    expect([403, 409]).toContain(again.statusCode);
    const cConvos = json<ConversationSummaryDto[]>(await t.app.inject({ method: 'GET', url: '/v1/conversations', headers: auth(c.token) }));
    expect(cConvos).toHaveLength(0);
    expect(t.mailer.lastTo(b.email)?.subject).toBe('Your UNDO account has been closed');
    expect(t.mailer.lastTo(a.email)?.subject).toBe('We reviewed your report');
    const twice = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/reports/${reportId}/resolve`,
      headers: auth(moderator.token),
      payload: { action: 'dismiss', reason: 'Changed my mind' },
    });
    expect(twice.statusCode).toBe(409);

    // Unban restores access and lifts the email block.
    const unban = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/users/${b.userId}/unban`,
      headers: auth(moderator.token),
      payload: { reason: 'Appeal upheld' },
    });
    expect(unban.statusCode).toBe(200);
    const back = await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: b.email, password: b.password } });
    expect(back.statusCode).toBe(200);
  });

  it('banned emails cannot be used to register again after the account is gone', async () => {
    const { a, b } = await matchedPair();
    const { reportId } = json<{ reportId: string }>(await report(a, b));
    await t.app.inject({
      method: 'POST',
      url: `/v1/admin/reports/${reportId}/resolve`,
      headers: auth(moderator.token),
      payload: { action: 'ban', reason: 'Scam' },
    });
    await t.pool.query(`delete from users where id = $1`, [b.userId]);
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { email: b.email, password: 'some long password', dateOfBirth: dobForAge(30), acceptTerms: true },
    });
    expect(res.statusCode).toBe(403);
    expect(json<ApiErrorBody>(res).error.code).toBe('registration_blocked');
  });

  it('a suspension hides the person and blocks member actions until it ends', async () => {
    const { a, b } = await matchedPair();
    const { reportId } = json<{ reportId: string }>(await report(a, b, { alsoBlock: false }));
    await t.app.inject({
      method: 'POST',
      url: `/v1/admin/reports/${reportId}/resolve`,
      headers: auth(moderator.token),
      payload: { action: 'suspend', reason: 'Rude', suspendDays: 3 },
    });
    const me = json<MeDto>(await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(b.token) }));
    expect(me.user.status).toBe('suspended');
    const blocked = await t.app.inject({ method: 'GET', url: '/v1/discovery', headers: auth(b.token) });
    expect(json<ApiErrorBody>(blocked).error.code).toBe('account_suspended');
    // Time passes: the suspension lapses on next use.
    await t.pool.query(`update users set suspended_until = now() - interval '1 minute' where id = $1`, [b.userId]);
    const after = json<MeDto>(await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(b.token) }));
    expect(after.user.status).toBe('active');
  });

  it('requires a reason and suspension length', async () => {
    const { a, b } = await matchedPair();
    const { reportId } = json<{ reportId: string }>(await report(a, b, { alsoBlock: false }));
    const res = await t.app.inject({
      method: 'POST',
      url: `/v1/admin/reports/${reportId}/resolve`,
      headers: auth(moderator.token),
      payload: { action: 'suspend', reason: 'x' },
    });
    expect(res.statusCode).toBe(400);
    expect(Object.keys(json<ApiErrorBody>(res).error.fields ?? {}).sort()).toEqual(['reason', 'suspendDays']);
  });

  it('moderates pending photos', async () => {
    const manual = await createTestContext({ photoModeration: 'manual' });
    try {
      const where = { city: 'Pendleton', location: { lat: 10, lng: 10 } };
      const viewer = await createPerson(manual, { ...where, gender: 'woman', seekGenders: ['man'] });
      const pending = await createPerson(manual, { ...where, gender: 'man', seekGenders: ['woman'] });
      const mod = await createPerson(manual, { city: 'Elsewhere', location: { lat: -10, lng: 10 } });
      await manual.pool.query(`insert into staff_members (user_id, role) values ($1, 'admin')`, [mod.userId]);
      expect((await discover(manual, viewer)).cards).toHaveLength(0);
      const queue = json<Array<{ id: string; userId: string }>>(
        await manual.app.inject({ method: 'GET', url: '/v1/admin/photos', headers: auth(mod.token) }),
      );
      const photo = queue.find((q) => q.userId === pending.userId)!;
      const reject = await manual.app.inject({
        method: 'POST',
        url: `/v1/admin/photos/${photo.id}/decision`,
        headers: auth(mod.token),
        payload: { decision: 'reject' },
      });
      expect(reject.statusCode).toBe(400);
      await manual.app.inject({
        method: 'POST',
        url: `/v1/admin/photos/${photo.id}/decision`,
        headers: auth(mod.token),
        payload: { decision: 'approve' },
      });
      expect((await discover(manual, viewer)).cards.map((c) => c.userId)).toEqual([pending.userId]);
    } finally {
      await manual.close();
    }
  });

  it('cannot rewrite the audit log', async () => {
    await expect(t.pool.query(`update audit_log set action = 'tampered'`)).rejects.toThrow(/append-only/);
    await expect(t.pool.query(`delete from audit_log`)).rejects.toThrow(/append-only/);
    await expect(t.pool.query(`truncate audit_log`)).rejects.toThrow(/append-only/);
    const { rows } = await t.pool.query(`select count(*)::int as n from audit_log where action = 'report.ban'`);
    expect(rows[0].n).toBeGreaterThan(0);
  });
});

describe('unverified accounts', () => {
  it('can still report people', async () => {
    const { b } = await matchedPair();
    const r = await register(t);
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: auth(r.token),
      payload: { userId: b.userId, category: 'scam_fraud', context: 'other' },
    });
    expect(res.statusCode).toBe(201);
  });
});
