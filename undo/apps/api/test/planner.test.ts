import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiErrorBody, PlanDto, ReportDetailDto } from '@undo/shared';
import { buildIcs, signCalendarUrl, verifyCalendarSignature } from '../src/planner/calendar';
import { auth, createPerson, createTestContext, json, makeMatch, openSocket, type Person, type TestContext } from './helpers';

let t: TestContext;
let n = 0;
let moderator: Person;
beforeAll(async () => {
  t = await createTestContext();
  moderator = await createPerson(t, { city: 'Staffton', location: { lat: 82, lng: 0 } });
  await t.pool.query(`insert into staff_members (user_id, role) values ($1, 'moderator')`, [moderator.userId]);
});
afterAll(async () => {
  await t.close();
});

async function matchedPair() {
  n += 1;
  const where = { city: `Planton ${n}`, location: { lat: -50 + n * 3, lng: 120 } };
  const a = await createPerson(t, { ...where, name: 'Ava', gender: 'woman', seekGenders: ['man'] });
  const b = await createPerson(t, { ...where, name: 'Ben', gender: 'man', seekGenders: ['woman'] });
  await t.pool.query(`update photos set moderation_status = 'approved' where user_id = any($1::uuid[])`, [[a.userId, b.userId]]);
  const m = await makeMatch(t, a, b);
  return { a, b, conversationId: m.conversationId, matchId: m.matchId };
}

const inFuture = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString();

const call = (p: Person, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
  t.app.inject({ method, url, headers: auth(p.token), ...(payload ? { payload } : {}) });

const startPlan = (p: Person, conversationId: string, title = 'Saturday') =>
  call(p, 'POST', `/v1/conversations/${conversationId}/plans`, { title });

const addIdea = (p: Person, planId: string, idea: { title?: string; place?: string | null; startsAt?: string } = {}) =>
  call(p, 'POST', `/v1/plans/${planId}/ideas`, { title: 'Coffee', place: 'Fernleaf Café, Market St', startsAt: inFuture(48), ...idea });

const voteOn = (p: Person, planId: string, ideaId: string, vote: 'yes' | 'no' | null) =>
  call(p, 'PUT', `/v1/plans/${planId}/ideas/${ideaId}/vote`, { vote });

const errorOf = (res: { body: string }) => (JSON.parse(res.body) as ApiErrorBody).error;

/** The path and query of a signed link (the tests talk to the app directly). */
const pathOf = (url: string) => url.replace('http://localhost:4000', '');

describe('planner', () => {
  it('lets either person start one plan at a time, and keeps it to the two of them', async () => {
    const { a, b, conversationId } = await matchedPair();
    expect(json<{ plan: PlanDto | null }>(await call(a, 'GET', `/v1/conversations/${conversationId}/plan`)).plan).toBeNull();

    const res = await startPlan(a, conversationId, 'Weekend plans');
    expect(res.statusCode).toBe(201);
    const plan = json<PlanDto>(res);
    expect(plan).toMatchObject({ title: 'Weekend plans', status: 'planning', startedByMe: true, ideas: [], calendarUrl: null });
    expect(plan.other).toEqual({ userId: b.userId, displayName: 'Ben' });

    const theirs = json<{ plan: PlanDto }>(await call(b, 'GET', `/v1/conversations/${conversationId}/plan`)).plan;
    expect(theirs).toMatchObject({ id: plan.id, startedByMe: false, other: { userId: a.userId, displayName: 'Ava' } });

    const second = await startPlan(b, conversationId);
    expect(second.statusCode).toBe(409);
    expect(errorOf(second).code).toBe('plan_exists');

    const stranger = await createPerson(t, { city: 'Elsewhere', location: { lat: 31, lng: 31 } });
    expect((await call(stranger, 'GET', `/v1/plans/${plan.id}`)).statusCode).toBe(404);
    expect((await call(stranger, 'GET', `/v1/conversations/${conversationId}/plan`)).statusCode).toBe(404);
    expect((await startPlan(stranger, conversationId)).statusCode).toBe(404);
    expect((await addIdea(stranger, plan.id)).statusCode).toBe(404);
    expect((await call(stranger, 'POST', `/v1/plans/${plan.id}/cancel`)).statusCode).toBe(404);

    // Once cancelled, a new plan can be started.
    expect(json<PlanDto>(await call(b, 'POST', `/v1/plans/${plan.id}/cancel`)).status).toBe('cancelled');
    expect((await startPlan(b, conversationId)).statusCode).toBe(201);
    const mine = json<PlanDto[]>(await call(a, 'GET', '/v1/plans'));
    expect(mine.map((p) => p.status)).toEqual(['planning', 'cancelled']);
  });

  it('checks each idea: a name, a time to come, no links, and at most five', async () => {
    const { a, b, conversationId } = await matchedPair();
    const plan = json<PlanDto>(await startPlan(a, conversationId));

    const past = await addIdea(a, plan.id, { startsAt: new Date(Date.now() - 60_000).toISOString() });
    expect(past.statusCode).toBe(400);
    expect(errorOf(past).fields?.startsAt).toBe('Choose a time that hasn’t passed');
    const far = await addIdea(a, plan.id, { startsAt: inFuture(24 * 200) });
    expect(errorOf(far).fields?.startsAt).toBe('Choose a time in the next six months');
    const link = await addIdea(a, plan.id, { place: 'see www.example.com' });
    expect(errorOf(link).fields?.place).toBe('Links can’t be added to plans');
    expect(errorOf(await addIdea(a, plan.id, { title: 'join me at http://x.test' })).fields?.title).toBe('Links can’t be added to plans');
    expect((await addIdea(a, plan.id, { title: 'x'.repeat(81) })).statusCode).toBe(400);
    expect((await addIdea(a, plan.id, { title: '   ' })).statusCode).toBe(400);
    expect((await addIdea(a, plan.id, { startsAt: 'next friday' })).statusCode).toBe(400);
    expect((await startPlan(b, conversationId, 'www.example.com')).statusCode).toBe(400);

    // A blank place is stored as none; suggesting an idea counts as your yes.
    const first = json<PlanDto>(await addIdea(b, plan.id, { place: '  ', title: 'Walk by the river' }));
    expect(first.ideas[0]).toMatchObject({ title: 'Walk by the river', place: null, proposedByMe: true, myVote: 'yes', theirVote: null });

    for (let i = 0; i < 4; i++) expect((await addIdea(a, plan.id, { startsAt: inFuture(30 + i) })).statusCode).toBe(201);
    const sixth = await addIdea(b, plan.id);
    expect(sixth.statusCode).toBe(409);
    expect(errorOf(sixth).code).toBe('too_many_ideas');

    // Only the person who suggested an idea can remove it.
    const ideaId = first.ideas[0]!.id;
    expect((await call(a, 'DELETE', `/v1/plans/${plan.id}/ideas/${ideaId}`)).statusCode).toBe(404);
    const after = json<PlanDto>(await call(b, 'DELETE', `/v1/plans/${plan.id}/ideas/${ideaId}`));
    expect(after.ideas).toHaveLength(4);
    expect((await addIdea(b, plan.id)).statusCode).toBe(201);
  });

  it('confirms an idea only once you both said yes, live for both of you', async () => {
    const { a, b, conversationId } = await matchedPair();
    const plan = json<PlanDto>(await startPlan(a, conversationId));
    const socket = await openSocket(t, b.token);
    try {
      const withIdea = json<PlanDto>(await addIdea(a, plan.id, { title: 'Dinner; then drinks, maybe', place: 'Bramble & Co' }));
      const ideaId = withIdea.ideas[0]!.id;
      const live = await socket.waitFor('plan.updated');
      expect(live.plan.ideas[0]).toMatchObject({ id: ideaId, proposedByMe: false, myVote: null, theirVote: 'yes' });

      const early = await call(a, 'POST', `/v1/plans/${plan.id}/confirm`, { ideaId });
      expect(early.statusCode).toBe(409);
      expect(errorOf(early).code).toBe('needs_both_yes');

      expect(json<PlanDto>(await voteOn(b, plan.id, ideaId, 'no')).ideas[0]).toMatchObject({ myVote: 'no', theirVote: 'yes' });
      expect(errorOf(await call(b, 'POST', `/v1/plans/${plan.id}/confirm`, { ideaId })).code).toBe('needs_both_yes');
      await voteOn(b, plan.id, ideaId, 'yes');

      const confirmed = json<PlanDto>(await call(b, 'POST', `/v1/plans/${plan.id}/confirm`, { ideaId }));
      expect(confirmed).toMatchObject({ status: 'confirmed', chosenIdeaId: ideaId });
      expect(confirmed.calendarUrl).toContain(`/v1/plans/${plan.id}/calendar.ics?user=${b.userId}&exp=`);
      // Ideas and votes are frozen once it's confirmed.
      expect(errorOf(await addIdea(a, plan.id)).code).toBe('plan_not_open');
      expect(errorOf(await voteOn(a, plan.id, ideaId, 'no')).code).toBe('plan_not_open');

      // The banner in the chat shows it, for both.
      const forA = json<{ plan: PlanDto }>(await call(a, 'GET', `/v1/conversations/${conversationId}/plan`)).plan;
      expect(forA).toMatchObject({ status: 'confirmed', chosenIdeaId: ideaId });
      expect(forA.calendarUrl).toContain(`user=${a.userId}`);

      // Change plans: back to planning with the ideas kept, nothing chosen.
      const reopened = json<PlanDto>(await call(a, 'POST', `/v1/plans/${plan.id}/reopen`));
      expect(reopened).toMatchObject({ status: 'planning', chosenIdeaId: null, calendarUrl: null });
      expect(reopened.ideas).toHaveLength(1);
      expect(errorOf(await call(a, 'POST', `/v1/plans/${plan.id}/reopen`)).code).toBe('plan_not_confirmed');

      // An idea whose time has passed can't be confirmed.
      await t.pool.query(`update outing_options set starts_at = now() - interval '1 minute' where id = $1`, [ideaId]);
      expect(errorOf(await call(a, 'POST', `/v1/plans/${plan.id}/confirm`, { ideaId })).code).toBe('idea_past');

      const cancelled = json<PlanDto>(await call(b, 'POST', `/v1/plans/${plan.id}/cancel`));
      expect(cancelled.status).toBe('cancelled');
      expect(errorOf(await call(b, 'POST', `/v1/plans/${plan.id}/cancel`)).code).toBe('plan_not_current');
      await expect
        .poll(() => {
          const last = socket.events.filter((e) => e.type === 'plan.updated').at(-1);
          return last?.type === 'plan.updated' ? last.plan.status : null;
        })
        .toBe('cancelled');
    } finally {
      socket.close();
    }
  });

  it('marks a confirmed plan as past six hours after it starts, so a new one can begin', async () => {
    const { a, b, conversationId } = await matchedPair();
    const plan = json<PlanDto>(await startPlan(a, conversationId));
    const ideaId = json<PlanDto>(await addIdea(a, plan.id)).ideas[0]!.id;
    await voteOn(b, plan.id, ideaId, 'yes');
    await call(a, 'POST', `/v1/plans/${plan.id}/confirm`, { ideaId });
    await t.pool.query(`update outing_options set starts_at = now() - interval '7 hours' where id = $1`, [ideaId]);

    expect(json<{ plan: PlanDto | null }>(await call(a, 'GET', `/v1/conversations/${conversationId}/plan`)).plan).toBeNull();
    expect(json<PlanDto>(await call(a, 'GET', `/v1/plans/${plan.id}`)).status).toBe('past');
    expect(errorOf(await call(a, 'POST', `/v1/plans/${plan.id}/reopen`)).code).toBe('plan_not_confirmed');
    expect(errorOf(await call(a, 'POST', `/v1/plans/${plan.id}/cancel`)).code).toBe('plan_not_current');
    expect((await startPlan(b, conversationId)).statusCode).toBe(201);
  });

  it('gives each person a calendar file that only works for that plan, while it lasts', async () => {
    const { a, b, conversationId } = await matchedPair();
    const plan = json<PlanDto>(await startPlan(a, conversationId, 'Friday night'));
    const startsAt = new Date(Math.ceil((Date.now() + 72 * 3600_000) / 60_000) * 60_000);
    const ideaId = json<PlanDto>(
      await addIdea(a, plan.id, { title: 'Jazz, then dinner', place: 'Blue Room; 4 Quay St', startsAt: startsAt.toISOString() }),
    ).ideas[0]!.id;
    await voteOn(b, plan.id, ideaId, 'yes');
    const confirmed = json<PlanDto>(await call(b, 'POST', `/v1/plans/${plan.id}/confirm`, { ideaId }));

    const res = await t.app.inject({ method: 'GET', url: pathOf(confirmed.calendarUrl!) });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/calendar; charset=utf-8');
    expect(res.headers['content-disposition']).toBe('attachment; filename="undo-plan.ics"');
    const ics = res.body.replace(/\r\n /g, '');
    expect(res.body.split('\r\n').every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
    const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    expect(ics).toContain(`DTSTART:${stamp(startsAt)}`);
    expect(ics).toContain(`DTEND:${stamp(new Date(startsAt.getTime() + 2 * 3600_000))}`);
    expect(ics).toContain('SUMMARY:Jazz\\, then dinner with Ava');
    expect(ics).toContain('LOCATION:Blue Room\\; 4 Quay St');
    expect(ics).toContain(`UID:${plan.id}@undo-plans`);

    // Someone else's signature, a tampered one, or one for the other person's ID don't work.
    const url = new URL(confirmed.calendarUrl!);
    const tampered = new URL(url);
    tampered.searchParams.set('user', a.userId);
    expect((await t.app.inject({ method: 'GET', url: tampered.pathname + tampered.search })).statusCode).toBe(403);
    const badSig = new URL(url);
    badSig.searchParams.set('sig', 'x'.repeat(43));
    expect((await t.app.inject({ method: 'GET', url: badSig.pathname + badSig.search })).statusCode).toBe(403);
    const later = new URL(url);
    later.searchParams.set('exp', String(Number(url.searchParams.get('exp')) + 3600));
    expect((await t.app.inject({ method: 'GET', url: later.pathname + later.search })).statusCode).toBe(403);
    expect((await t.app.inject({ method: 'GET', url: `/v1/plans/${plan.id}/calendar.ics` })).statusCode).toBe(404);

    // A signature made for a stranger doesn't get them the plan.
    const stranger = await createPerson(t, { city: 'Elsewhere', location: { lat: 32, lng: 32 } });
    const theirs = signCalendarUrl('http://localhost:4000', t.deps.config.appSecret, plan.id, stranger.userId);
    expect((await t.app.inject({ method: 'GET', url: pathOf(theirs) })).statusCode).toBe(404);

    // Once the plan is reopened, the link stops working until it's confirmed again.
    await call(a, 'POST', `/v1/plans/${plan.id}/reopen`);
    const reopened = await t.app.inject({ method: 'GET', url: pathOf(confirmed.calendarUrl!) });
    expect(reopened.statusCode).toBe(409);
    expect(errorOf(reopened).code).toBe('plan_not_confirmed');
  });

  it('signs calendar links for one to two hours', () => {
    const now = Date.UTC(2026, 11, 7, 10, 30);
    const url = new URL(signCalendarUrl('https://api.example', 'secret', 'plan', 'user', now));
    const exp = url.searchParams.get('exp')!;
    const sig = url.searchParams.get('sig')!;
    expect(Number(exp)).toBe(Date.UTC(2026, 11, 7, 12) / 1000);
    expect(verifyCalendarSignature('secret', 'plan', 'user', exp, sig, now)).toBe(true);
    expect(verifyCalendarSignature('secret', 'plan', 'user', exp, sig, Date.UTC(2026, 11, 7, 12))).toBe(false);
    expect(verifyCalendarSignature('other', 'plan', 'user', exp, sig, now)).toBe(false);
    expect(verifyCalendarSignature('secret', 'plan2', 'user', exp, sig, now)).toBe(false);
    expect(verifyCalendarSignature('secret', 'plan', 'user', '1e9', sig, now)).toBe(false);
    expect(verifyCalendarSignature('secret', 'plan', 'user', exp, undefined, now)).toBe(false);
  });

  it('writes calendar text safely: escaped, folded at 75 bytes without splitting characters', () => {
    const ics = buildIcs({
      uid: 'u@undo-plans',
      start: new Date(Date.UTC(2026, 11, 12, 19)),
      end: new Date(Date.UTC(2026, 11, 12, 21)),
      summary: 'A\\B; C, D\nE',
      location: null,
      description: `${'é'.repeat(60)} 😀😀😀😀😀😀😀😀😀😀`,
      stamp: new Date(Date.UTC(2026, 11, 7)),
    });
    const lines = ics.split('\r\n');
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(lines).toContain('SUMMARY:A\\\\B\\; C\\, D\\nE');
    expect(lines).toContain('DTSTART:20261212T190000Z');
    expect(lines).toContain('DTSTAMP:20261207T000000Z');
    expect(ics).not.toContain('LOCATION');
    for (const line of lines) {
      expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
      expect(Buffer.from(line).toString()).not.toContain('�');
    }
    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain(`DESCRIPTION:${'é'.repeat(60)} 😀😀😀😀😀😀😀😀😀😀`);
  });

  it('can’t be started with someone who can’t take part right now', async () => {
    const { a, b, conversationId } = await matchedPair();
    const plan = json<PlanDto>(await startPlan(a, conversationId));
    await t.pool.query(`update users set status = 'suspended' where id = $1`, [b.userId]);
    expect(errorOf(await addIdea(a, plan.id)).code).toBe('recipient_unavailable');
    // You can still call it off.
    expect((await call(a, 'POST', `/v1/plans/${plan.id}/cancel`)).statusCode).toBe(200);
    const res = await startPlan(a, conversationId);
    expect(res.statusCode).toBe(403);
    expect(errorOf(res).code).toBe('recipient_unavailable');
  });

  it('ends with the match', async () => {
    const { a, b, conversationId, matchId } = await matchedPair();
    const plan = json<PlanDto>(await startPlan(a, conversationId));
    await addIdea(b, plan.id);
    expect((await t.app.inject({ method: 'DELETE', url: `/v1/matches/${matchId}`, headers: auth(a.token) })).statusCode).toBe(204);
    expect((await call(a, 'GET', `/v1/plans/${plan.id}`)).statusCode).toBe(404);
    const { rows } = await t.pool.query(`select 1 from outings where id = $1`, [plan.id]);
    expect(rows).toHaveLength(0);
    expect(json<PlanDto[]>(await call(b, 'GET', '/v1/plans'))).toEqual([]);
  });

  it('is kept as report evidence in time order, and is in the data export', async () => {
    const { a, b, conversationId } = await matchedPair();
    await call(a, 'POST', `/v1/conversations/${conversationId}/messages`, { clientId: randomUUID(), body: 'Fancy a plan?' });
    const plan = json<PlanDto>(await startPlan(b, conversationId, 'Our first meet'));
    const startsAt = new Date(Date.now() + 10 * 86_400_000);
    startsAt.setUTCHours(19, 0, 0, 0);
    const idea = json<PlanDto>(await addIdea(b, plan.id, { title: 'Come to mine', place: '12 Hill Rd', startsAt: startsAt.toISOString() }));
    await voteOn(a, plan.id, idea.ideas[0]!.id, 'no');

    const exp = json<{ plansStarted: Array<{ title: string }>; planIdeas: Array<{ title: string; place: string }>; planVotes: Array<{ vote: string }> }>(
      await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(b.token) }),
    );
    expect(exp.plansStarted.map((p) => p.title)).toEqual(['Our first meet']);
    expect(exp.planIdeas).toMatchObject([{ title: 'Come to mine', place: '12 Hill Rd' }]);
    expect(exp.planVotes.map((v) => v.vote)).toEqual(['yes']);
    const theirs = json<{ planVotes: Array<{ vote: string; idea: string }> }>(
      await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(a.token) }),
    );
    expect(theirs.planVotes).toMatchObject([{ vote: 'no', idea: 'Come to mine' }]);

    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: auth(a.token),
      payload: { userId: b.userId, category: 'harassment', context: 'conversation', details: 'Pushing to meet at their home' },
    });
    expect(res.statusCode).toBe(201);
    const { reportId } = json<{ reportId: string }>(res);
    const detail = json<ReportDetailDto>(
      await t.app.inject({ method: 'GET', url: `/v1/admin/reports/${reportId}`, headers: auth(moderator.token) }),
    );
    const when = startsAt.toUTCString().slice(0, 16).replace(',', '');
    expect(detail.messages.map((m) => [m.fromReporter, m.body, m.plan ?? false])).toEqual([
      [true, 'Fancy a plan?', false],
      [false, 'Started a plan: Our first meet', true],
      [false, `Suggested: Come to mine · 12 Hill Rd · ${when} 19:00 UTC`, true],
    ]);
  });
});
