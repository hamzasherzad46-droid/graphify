import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SPARK_MAX_ROUNDS, SPARK_ROUNDS_TO_FILL, type ApiErrorBody, type CapabilitiesDto, type ReportDetailDto, type SparkDto } from '@undo/shared';
import { auth, createPerson, createTestContext, json, makeMatch, openSocket, type Person, type TestContext } from './helpers';
import { ScriptedAi } from './fake-ai';
import { AiError } from '../src/ai/model';
import { checkQuestion } from '../src/spark/routes';

const sparkOn = { ai: { apiKey: 'test-key', spark: true, coach: true, sparkModel: 'test-spark', coachModel: 'test-coach' } };

let t: TestContext;
const ai = new ScriptedAi();
let moderator: Person;
let n = 0;
beforeAll(async () => {
  t = await createTestContext(sparkOn, { ai });
  moderator = await createPerson(t, { city: 'Staffton', location: { lat: 79, lng: 10 } });
  await t.pool.query(`insert into staff_members (user_id, role) values ($1, 'moderator')`, [moderator.userId]);
});
afterAll(async () => {
  await t.close();
});

async function matchedPair() {
  n += 1;
  const where = { city: `Sparkton ${n}`, location: { lat: -60 + n * 3, lng: 120 } };
  const a = await createPerson(t, { ...where, name: 'Ava', gender: 'woman', seekGenders: ['man'], interests: ['coffee', 'hiking', 'jazz'] });
  const b = await createPerson(t, { ...where, name: 'Ben', gender: 'man', seekGenders: ['woman'], interests: ['coffee', 'cinema', 'jazz'] });
  const m = await makeMatch(t, a, b);
  return { a, b, conversationId: m.conversationId, matchId: m.matchId };
}

const get = async (p: Person, c: string) => {
  const res = await t.app.inject({ method: 'GET', url: `/v1/conversations/${c}/spark`, headers: auth(p.token) });
  expect(res.statusCode).toBe(200);
  return json<SparkDto>(res);
};
const next = (p: Person, c: string) => t.app.inject({ method: 'POST', url: `/v1/conversations/${c}/spark/next`, headers: auth(p.token) });
const answer = (p: Person, c: string, roundId: string, payload: Record<string, unknown>) =>
  t.app.inject({ method: 'POST', url: `/v1/conversations/${c}/spark/rounds/${roundId}/answer`, headers: auth(p.token), payload });
const idea = (p: Person, c: string, again = false) =>
  t.app.inject({ method: 'POST', url: `/v1/conversations/${c}/spark/date-idea`, headers: auth(p.token), payload: again ? { again: true } : {} });
const say = (p: Person, c: string, body: string) =>
  t.app.inject({ method: 'POST', url: `/v1/conversations/${c}/messages`, headers: auth(p.token), payload: { clientId: randomUUID(), body } });

/** Both answer the waiting question (the first option, or a sentence). */
async function bothAnswer(a: Person, b: Person, c: string): Promise<SparkDto> {
  const s = json<SparkDto>(await next(a, c));
  const round = s.current!;
  const body = round.kind === 'choice' ? { choice: 0 } : { text: 'Slow mornings and good coffee.' };
  expect((await answer(a, c, round.id, body)).statusCode).toBe(200);
  const res = await answer(b, c, round.id, round.kind === 'choice' ? { choice: 1, text: 'Easy one' } : { text: 'Seeing friends.' });
  expect(res.statusCode).toBe(200);
  return json<SparkDto>(res);
}

describe('Spark', () => {
  it('asks both the same question, keeps answers private until both reply, then shows both', async () => {
    const caps = json<CapabilitiesDto>(await t.app.inject({ method: 'GET', url: '/v1/capabilities' }));
    expect(caps.features.spark).toBe(true);
    const { a, b, conversationId: c } = await matchedPair();
    const empty = await get(a, c);
    expect(empty).toMatchObject({ lock: null, current: null, history: [], dateIdea: null, canAskNext: true, progress: { done: 0, target: SPARK_ROUNDS_TO_FILL } });

    const bSocket = await openSocket(t, b.token);
    const calls = ai.questionRequests.length;
    const started = json<SparkDto>(await next(a, c));
    expect(started.current).toMatchObject({ number: 1, level: 'light', kind: 'choice', options: ['Option A1', 'Option B1'], mine: null, theirs: null, theyAnswered: false });
    expect(started.canAskNext).toBe(false);
    expect((await bSocket.waitFor('spark.updated')).conversationId).toBe(c);
    // Asking again while a question waits doesn't ask the AI again.
    expect(json<SparkDto>(await next(b, c)).current!.id).toBe(started.current!.id);
    expect(ai.questionRequests.length).toBe(calls + 1);
    const sent = ai.questionRequests.at(-1)!;
    expect(sent).toMatchObject({ round: 1, level: 'light', kind: 'choice', asked: [] });
    expect(sent.people[0].interests).toContain('Coffee');

    const roundId = started.current!.id;
    // A choice needs a choice; links aren't allowed.
    expect((await answer(a, c, roundId, { text: 'No choice' })).statusCode).toBe(400);
    expect((await answer(a, c, roundId, { choice: 0, text: 'see www.example.com' })).statusCode).toBe(400);
    expect((await answer(a, c, roundId, { choice: 2 })).statusCode).toBe(400);
    const aView = json<SparkDto>(await answer(a, c, roundId, { choice: 0, text: 'Always' }));
    expect(aView.current).toMatchObject({ mine: { choice: 0, text: 'Always' }, theirs: null, theyAnswered: false });
    // Ben sees that Ava answered, but not what.
    const bView = await get(b, c);
    expect(bView.current).toMatchObject({ mine: null, theirs: null, theyAnswered: true });
    expect(JSON.stringify(bView)).not.toContain('Always');
    // Ava can change her answer before Ben answers.
    await answer(a, c, roundId, { choice: 1 });

    const revealed = json<SparkDto>(await answer(b, c, roundId, { choice: 0 }));
    expect(revealed.current).toBeNull();
    expect(revealed.history[0]).toMatchObject({ id: roundId, mine: { choice: 0, text: null }, theirs: { choice: 1, text: null } });
    expect(revealed.progress.done).toBe(1);
    expect(revealed.canAskNext).toBe(true);
    expect((await get(a, c)).history[0]).toMatchObject({ mine: { choice: 1 }, theirs: { choice: 0 } });
    // Closed once both are in.
    const late = await answer(a, c, roundId, { choice: 0 });
    expect(late.statusCode).toBe(409);
    expect(json<ApiErrorBody>(late).error.code).toBe('spark_revealed');
    bSocket.close();
  });

  it('gets deeper, fills the chemistry bar, then suggests a date idea; never sees the chat', async () => {
    const { a, b, conversationId: c } = await matchedPair();
    await say(a, c, 'my secret word is pineapple-42');
    await say(b, c, 'mine is mango-17');
    const before = ai.questionRequests.length;
    let s: SparkDto | null = null;
    for (let i = 1; i <= SPARK_ROUNDS_TO_FILL; i++) {
      if (i === SPARK_ROUNDS_TO_FILL) {
        const early = await idea(a, c);
        expect(early.statusCode).toBe(409);
        expect(json<ApiErrorBody>(early).error.code).toBe('spark_not_full');
      }
      s = await bothAnswer(a, b, c);
    }
    const asked = ai.questionRequests.slice(before);
    expect(asked.map((r) => `${r.level}/${r.kind}`)).toEqual(['light/choice', 'light/choice', 'medium/choice', 'medium/open', 'deep/open', 'deep/open']);
    expect(asked[5]!.asked).toHaveLength(5);
    expect(s!.progress).toEqual({ done: SPARK_ROUNDS_TO_FILL, target: SPARK_ROUNDS_TO_FILL });

    const withIdea = json<SparkDto>(await idea(a, c));
    expect(withIdea.dateIdea).toMatchObject({ title: 'Market morning' });
    const dateRequest = ai.dateRequests.at(-1)!;
    expect(dateRequest.answers).toHaveLength(SPARK_ROUNDS_TO_FILL);
    // "a" is whoever's id sorts first, so the order is the same for both of them.
    const avaFirst = a.userId < b.userId;
    expect(dateRequest.answers[0]).toMatchObject(
      avaFirst ? { a: 'Option A1', b: 'Option B1: Easy one' } : { a: 'Option B1: Easy one', b: 'Option A1' },
    );
    expect(dateRequest.areas).toEqual([`Sparkton ${n}, United Kingdom`]);
    // Asking again without "again" returns the same idea; "again" asks for a new one.
    const count = ai.dateRequests.length;
    await idea(b, c);
    expect(ai.dateRequests.length).toBe(count);
    ai.dateQueue.push({ title: 'Gallery stroll', idea: 'Wander a free gallery, then a coffee nearby.', why: 'You both like art.' });
    expect(json<SparkDto>(await idea(b, c, true)).dateIdea!.title).toBe('Gallery stroll');

    // Spark never sees the chat: nothing from the messages reached the AI.
    const everything = JSON.stringify([...ai.questionRequests, ...ai.dateRequests]);
    expect(everything).not.toMatch(/pineapple|mango/);

    // In each person's export.
    const exp = await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(a.token) });
    expect(exp.json().sparkAnswers).toHaveLength(SPARK_ROUNDS_TO_FILL);

    // It stops after the last question.
    for (let i = SPARK_ROUNDS_TO_FILL + 1; i <= SPARK_MAX_ROUNDS; i++) s = await bothAnswer(a, b, c);
    expect(s!.canAskNext).toBe(false);
    const done = await next(a, c);
    expect(done.statusCode).toBe(409);
    expect(json<ApiErrorBody>(done).error.code).toBe('spark_finished');
  });

  it('waits while Voice First applies', async () => {
    const { a, b, conversationId: c } = await matchedPair();
    await t.app.inject({ method: 'PATCH', url: '/v1/me/privacy', headers: auth(b.token), payload: { voiceMessages: 'voice_first' } });
    expect((await get(a, c)).lock).toBe('voice_first_them');
    expect((await get(b, c)).lock).toBe('voice_first_you');
    expect((await get(a, c)).canAskNext).toBe(false);
    const res = await next(a, c);
    expect(res.statusCode).toBe(409);
    expect(json<ApiErrorBody>(res).error.code).toBe('spark_paused');
    // Once Ben has written, Spark starts.
    expect((await say(b, c, 'Hi Ava!')).statusCode).toBe(201);
    expect((await get(a, c)).lock).toBeNull();
    expect((await next(a, c)).statusCode).toBe(200);
  });

  it('makes one AI call when both open Spark together, and reports AI failures plainly', async () => {
    const { a, b, conversationId: c } = await matchedPair();
    const calls = ai.questionRequests.length;
    ai.delayMs = 150;
    const [ra, rb] = await Promise.all([next(a, c), next(b, c)]);
    ai.delayMs = 0;
    expect([ra.statusCode, rb.statusCode]).toEqual([200, 200]);
    expect(ai.questionRequests.length).toBe(calls + 1);
    expect(json<SparkDto>(ra).current!.id).toBe(json<SparkDto>(rb).current!.id);
    await answer(a, c, json<SparkDto>(ra).current!.id, { choice: 0 });
    await answer(b, c, json<SparkDto>(ra).current!.id, { choice: 0 });

    // A question that can't be used is tried once more, then reported.
    ai.questionQueue.push({ question: 'Pick one', optionA: 'Same', optionB: 'same' }, { question: 'Pick one', optionA: null, optionB: null });
    let res = await next(a, c);
    expect(res.statusCode).toBe(502);
    expect(json<ApiErrorBody>(res).error.code).toBe('ai_failed');
    ai.questionQueue.push(new AiError('unavailable', 'overloaded'));
    res = await next(a, c);
    expect(res.statusCode).toBe(503);
    ai.questionQueue.push(new AiError('refused', 'no'));
    res = await next(a, c);
    expect(res.statusCode).toBe(422);
    // Nothing half-made was saved.
    expect((await get(a, c)).current).toBeNull();
    expect((await next(a, c)).statusCode).toBe(200);
  });

  it('keeps answers both saw as report evidence, and goes with the match', async () => {
    const { a, b, conversationId: c, matchId } = await matchedPair();
    const s = await bothAnswer(a, b, c);
    const round = s.history[0]!;
    // A question Ben answered but Ava hasn't: not evidence (Ava never saw it).
    const open = json<SparkDto>(await next(a, c)).current!;
    await answer(b, c, open.id, { choice: 1, text: 'hidden until both answer' });

    const report = await t.app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: auth(a.token),
      payload: { userId: b.userId, category: 'harassment', context: 'conversation', details: 'Rude Spark answer' },
    });
    expect(report.statusCode).toBe(201);
    const { reportId } = json<{ reportId: string }>(report);
    const detail = json<ReportDetailDto>(await t.app.inject({ method: 'GET', url: `/v1/admin/reports/${reportId}`, headers: auth(moderator.token) }));
    const spark = detail.messages.filter((m) => m.spark);
    expect(spark).toHaveLength(2);
    expect(spark.map((m) => m.body).join('\n')).toContain(`Spark answer to “${round.question}”`);
    expect(JSON.stringify(detail.messages)).not.toContain('hidden until both answer');

    // Reporting also blocked Ben, which removed the match, and Spark with it.
    const left = await t.pool.query(`select 1 from spark_rounds where match_id = $1`, [matchId]);
    expect(left.rowCount).toBe(0);
    expect((await t.app.inject({ method: 'GET', url: `/v1/conversations/${c}/spark`, headers: auth(a.token) })).statusCode).toBe(404);
  });

  it('is only for the two people in the match, and goes when they unmatch', async () => {
    const { a, b, conversationId: c, matchId } = await matchedPair();
    const stranger = await createPerson(t, { city: 'Elsewhere', location: { lat: 70, lng: 70 } });
    expect((await t.app.inject({ method: 'GET', url: `/v1/conversations/${c}/spark`, headers: auth(stranger.token) })).statusCode).toBe(404);
    expect((await next(stranger, c)).statusCode).toBe(404);
    await bothAnswer(a, b, c);
    const del = await t.app.inject({ method: 'DELETE', url: `/v1/matches/${matchId}`, headers: auth(b.token) });
    expect([200, 204]).toContain(del.statusCode);
    expect((await t.pool.query(`select 1 from spark_rounds where match_id = $1`, [matchId])).rowCount).toBe(0);
    expect((await t.pool.query(`select 1 from spark_answers where user_id = any($1::uuid[])`, [[a.userId, b.userId]])).rowCount).toBe(0);
    expect((await t.app.inject({ method: 'GET', url: `/v1/conversations/${c}/spark`, headers: auth(a.token) })).statusCode).toBe(404);
  });
});

describe('checking a Spark question', () => {
  it('accepts a good one and refuses unusable ones', () => {
    expect(checkQuestion({ question: '  Beach  or mountains? ', optionA: 'Beach', optionB: 'Mountains' }, 'choice')).toEqual({
      question: 'Beach or mountains?',
      options: ['Beach', 'Mountains'],
    });
    expect(checkQuestion({ question: 'What makes a good Sunday?', optionA: 'x', optionB: 'y' }, 'open')).toEqual({
      question: 'What makes a good Sunday?',
      options: null,
    });
    expect(() => checkQuestion({ question: 'Pick', optionA: null, optionB: 'B' }, 'choice')).toThrow(AiError);
    expect(() => checkQuestion({ question: 'Visit www.x.example?', optionA: null, optionB: null }, 'open')).toThrow(AiError);
    expect(() => checkQuestion({ question: 'x'.repeat(201), optionA: null, optionB: null }, 'open')).toThrow(AiError);
  });
});
