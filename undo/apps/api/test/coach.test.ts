import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import type { ApiErrorBody, CapabilitiesDto, CoachStateDto, MeDto } from '@undo/shared';
import { auth, createPerson, createTestContext, json, makeJpeg, uploadPhoto, type Person, type TestContext } from './helpers';
import { defaultCoach, ScriptedAi } from './fake-ai';
import { AiError } from '../src/ai/model';
import { checkCoachOutput } from '../src/coach/routes';

const coachOn = { ai: { apiKey: 'test-key', spark: true, coach: true, sparkModel: 'test-spark', coachModel: 'test-coach' } };

describe('Profile Coach when Claude is not connected', () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestContext();
  });
  afterAll(async () => {
    await t.close();
  });

  it('is hidden and refuses requests', async () => {
    const p = await createPerson(t);
    const caps = json<CapabilitiesDto>(await t.app.inject({ method: 'GET', url: '/v1/capabilities' }));
    expect(caps.features.profileCoach).toBe(false);
    expect(caps.features.spark).toBe(false);
    const res = await t.app.inject({ method: 'POST', url: '/v1/me/coach', headers: auth(p.token), payload: { about: 'I like long walks and good coffee.' } });
    expect(res.statusCode).toBe(404);
    expect(json<ApiErrorBody>(res).error.code).toBe('not_available');
  });
});

describe('Profile Coach', () => {
  let t: TestContext;
  const ai = new ScriptedAi();
  beforeAll(async () => {
    t = await createTestContext(coachOn, { ai });
  });
  afterAll(async () => {
    await t.close();
  });

  const run = (p: Person, about = 'I’m a nurse who loves bouldering, bad puns and Sunday markets.') =>
    t.app.inject({ method: 'POST', url: '/v1/me/coach', headers: auth(p.token), payload: { about } });
  const me = async (p: Person) => json<MeDto>(await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(p.token) }));

  it('reviews every photo, suggests an order, writes bios and prompt answers, and keeps it private', async () => {
    const caps = json<CapabilitiesDto>(await t.app.inject({ method: 'GET', url: '/v1/capabilities' }));
    expect(caps.features.profileCoach).toBe(true);
    const p = await createPerson(t, { name: 'Ada' });
    // A big second photo: it reaches the AI resized to fit 1024 pixels.
    expect((await uploadPhoto(t, p.token, await makeJpeg({ width: 1600, height: 2000 }))).statusCode).toBe(201);
    const saved = await t.app.inject({
      method: 'PUT',
      url: '/v1/me/profile',
      headers: auth(p.token),
      payload: {
        displayName: 'Ada',
        bio: 'Here for good conversation.',
        gender: 'woman',
        intents: ['relationship'],
        languages: ['en'],
        interests: ['coffee', 'hiking', 'cinema'],
        countryCode: 'GB',
        city: 'London',
        prompts: [{ promptId: 'perfect_sunday', answer: 'Markets.' }],
      },
    });
    expect(saved.statusCode).toBe(200);

    const res = await run(p);
    expect(res.statusCode).toBe(200);
    const { review } = json<CoachStateDto>(res);
    const photos = (await me(p)).photos;
    expect(review!.photos.map((x) => x.photoId)).toEqual(photos.map((x) => x.id));
    expect(review!.photos.map((x) => x.score)).toEqual([7, 6]);
    expect(review!.photos[0]!.issues).toEqual(['lighting']);
    expect(review!.photos[0]!.thumbUrl).toContain('/v1/media/');
    expect(review!.suggestedOrder).toEqual([photos[1]!.id, photos[0]!.id]);
    expect(review!.orderApplied).toBe(false);
    expect(review!.photosChanged).toBe(false);
    expect(review!.bios).toHaveLength(3);
    expect(review!.about).toBe('I’m a nurse who loves bouldering, bad puns and Sunday markets.');
    expect(review!.model).toBe('scripted-model');

    // What the AI was given: what they wrote, their public profile and their photos. Never their
    // name, age, gender or location.
    const sent = ai.coachRequests.at(-1)!;
    expect(sent.about).toContain('bouldering');
    expect(sent.photos).toHaveLength(2);
    const sizes = await Promise.all(sent.photos.map((b) => sharp(b).metadata()));
    expect(sizes.every((m) => m.format === 'jpeg' && Math.max(m.width!, m.height!) <= 1024)).toBe(true);
    expect(JSON.stringify(sent.profile)).not.toMatch(/Ada|London|woman|51\.5/);
    expect(sent.answered).toEqual([{ promptId: 'perfect_sunday', question: 'My idea of a perfect Sunday', answer: 'Markets.' }]);
    expect(sent.offered.length).toBeGreaterThan(5);

    // The prompt suggestion shows next to what they have now.
    const promptRes = await t.app.inject({ method: 'GET', url: '/v1/me/coach', headers: auth(p.token) });
    const again = json<CoachStateDto>(promptRes).review!;
    expect(again.prompts).toEqual([
      { promptId: 'perfect_sunday', question: 'My idea of a perfect Sunday', answer: 'Coffee, a long walk and a film.', tip: 'Be specific.', current: 'Markets.' },
    ]);

    // Using the suggested order with the existing photo order endpoint.
    const order = await t.app.inject({ method: 'PUT', url: '/v1/me/photos/order', headers: auth(p.token), payload: { photoIds: again.suggestedOrder } });
    expect(order.statusCode).toBe(200);
    const applied = json<CoachStateDto>(await t.app.inject({ method: 'GET', url: '/v1/me/coach', headers: auth(p.token) })).review!;
    expect(applied.orderApplied).toBe(true);

    // A photo removed since: it drops out, and the review says the photos changed.
    await t.app.inject({ method: 'DELETE', url: `/v1/me/photos/${photos[0]!.id}`, headers: auth(p.token) });
    const changed = json<CoachStateDto>(await t.app.inject({ method: 'GET', url: '/v1/me/coach', headers: auth(p.token) })).review!;
    expect(changed.photosChanged).toBe(true);
    expect(changed.photos.map((x) => x.photoId)).toEqual([photos[1]!.id]);
    expect(changed.suggestedOrder).toEqual([photos[1]!.id]);

    // Only they can see it: in their export, gone when they delete it.
    const exp = await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(p.token) });
    expect(exp.json().profileCoach.about).toContain('bouldering');
    expect((await t.app.inject({ method: 'DELETE', url: '/v1/me/coach', headers: auth(p.token) })).statusCode).toBe(204);
    expect(json<CoachStateDto>(await t.app.inject({ method: 'GET', url: '/v1/me/coach', headers: auth(p.token) })).review).toBeNull();
  });

  it('checks what it is given', async () => {
    const p = await createPerson(t);
    for (const about of ['Too short', 'See www.example.com for more about me and my life']) {
      const res = await run(p, about);
      expect(res.statusCode).toBe(400);
    }
    const noPhotos = await createPerson(t, { photo: false });
    const res = await run(noPhotos);
    expect(res.statusCode).toBe(409);
    expect(json<ApiErrorBody>(res).error.code).toBe('photos_required');
  });

  it('tries once more when the answer is unusable, and says plainly when it fails', async () => {
    const p = await createPerson(t);
    const calls = ai.coachRequests.length;
    // Missing the only photo, then fine: one retry, and it works.
    ai.coachQueue.push({ ...defaultCoach(1), photos: [] });
    expect((await run(p)).statusCode).toBe(200);
    expect(ai.coachRequests.length).toBe(calls + 2);

    ai.coachQueue.push({ ...defaultCoach(1), photos: [] }, { ...defaultCoach(1), bios: ['https://spam.example'] });
    let res = await run(p);
    expect(res.statusCode).toBe(502);
    expect(json<ApiErrorBody>(res).error.code).toBe('ai_failed');

    ai.coachQueue.push(new AiError('refused', 'no'));
    res = await run(p);
    expect(res.statusCode).toBe(422);
    expect(json<ApiErrorBody>(res).error.code).toBe('ai_declined');

    ai.coachQueue.push(new AiError('unavailable', 'overloaded'));
    res = await run(p);
    expect(res.statusCode).toBe(503);
    expect(json<ApiErrorBody>(res).error.code).toBe('ai_unavailable');
    // The review from the successful run is still there.
    expect(json<CoachStateDto>(await t.app.inject({ method: 'GET', url: '/v1/me/coach', headers: auth(p.token) })).review).not.toBeNull();
  });

  it('is deleted with the account', async () => {
    const p = await createPerson(t);
    expect((await run(p)).statusCode).toBe(200);
    const del = await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: auth(p.token), payload: { password: p.password } });
    expect(del.statusCode).toBe(204);
    const left = await t.pool.query(`select 1 from profile_coach_reviews where user_id = $1`, [p.userId]);
    expect(left.rowCount).toBe(0);
  });
});

describe('checking the coach’s answer', () => {
  const offered = new Set(['perfect_sunday', 'green_flag']);
  it('repairs what it can', () => {
    const out = checkCoachOutput(
      {
        ...defaultCoach(3),
        photos: [
          { photo: 2, score: 14, strengths: 'x'.repeat(900), improvements: 'Fine.', issues: ['blurry', 'blurry'] },
          { photo: 1, score: 0, strengths: 'Good.', improvements: 'Fine.', issues: [] },
          { photo: 3, score: 6.6, strengths: 'Good.', improvements: 'Fine.', issues: [] },
          { photo: 3, score: 1, strengths: 'Duplicate.', improvements: 'Ignored.', issues: [] },
        ],
        order: [3, 3, 9, 1],
        bios: ['  One  ', 'Visit https://x.example', '', 'Two', 'Three', 'Four'],
        prompts: [
          { promptId: 'perfect_sunday', answer: 'Markets.', tip: 'Tip.' },
          { promptId: 'perfect_sunday', answer: 'Again.', tip: 'Tip.' },
          { promptId: 'retired_or_unknown', answer: 'No.', tip: 'Tip.' },
          { promptId: 'green_flag', answer: 'y'.repeat(201), tip: 'Tip.' },
        ],
      },
      3,
      offered,
    );
    expect(out.photos.map((p) => [p.photo, p.score])).toEqual([[1, 1], [2, 10], [3, 7]]);
    expect(out.photos[1]!.strengths.length).toBeLessThanOrEqual(400);
    expect(out.photos[1]!.issues).toEqual(['blurry']);
    expect(out.order).toEqual([3, 1, 2]);
    expect(out.bios).toEqual(['One', 'Two', 'Three']);
    expect(out.prompts.map((p) => p.promptId)).toEqual(['perfect_sunday']);
  });

  it('refuses a review that misses photos or has no usable bio', () => {
    expect(() => checkCoachOutput({ ...defaultCoach(2), photos: defaultCoach(1).photos }, 2, offered)).toThrow(AiError);
    expect(() => checkCoachOutput({ ...defaultCoach(1), bios: ['www.spam.example'] }, 1, offered)).toThrow(AiError);
  });
});
