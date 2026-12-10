import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AdminUserDetailDto, ApiErrorBody, MeDto, ReportDetailDto } from '@undo/shared';
import { auth, createPerson, createTestContext, discover, json, type Person, type TestContext } from './helpers';

let t: TestContext;
let moderator: Person;
let cityCounter = 0;
beforeAll(async () => {
  t = await createTestContext();
  moderator = await createPerson(t, { city: 'Staffton', location: { lat: 80, lng: 0 } });
  await t.pool.query(`insert into staff_members (user_id, role) values ($1, 'moderator')`, [moderator.userId]);
});
afterAll(async () => {
  await t.close();
});

/** Two people who can see each other, in a town of their own. */
async function pair() {
  cityCounter += 1;
  const where = { city: `Promptville ${cityCounter}`, location: { lat: -50 + cityCounter * 4, lng: 20 } };
  const a = await createPerson(t, { ...where, name: 'Ada', gender: 'woman', seekGenders: ['man'] });
  const b = await createPerson(t, { ...where, name: 'Ben', gender: 'man', seekGenders: ['woman'] });
  return { a, b };
}

const BASE_PROFILE = {
  displayName: 'Ben',
  bio: 'Here for good conversation.',
  gender: 'man',
  intents: ['relationship'],
  languages: ['en'],
  interests: ['coffee', 'hiking', 'cinema'],
  countryCode: 'GB',
};

function saveProfile(p: Person, city: string, extra: Record<string, unknown>) {
  return t.app.inject({ method: 'PUT', url: '/v1/me/profile', headers: auth(p.token), payload: { ...BASE_PROFILE, city, ...extra } });
}
async function me(p: Person) {
  return json<MeDto>(await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(p.token) }));
}

describe('profile prompts', () => {
  it('saves up to three in order, with the question’s wording, and shows them on cards', async () => {
    const { a, b } = await pair();
    const city = `Promptville ${cityCounter}`;
    const res = await saveProfile(b, city, {
      prompts: [
        { promptId: 'comfort_food', answer: '  Dal and rice, every time.  ' },
        { promptId: 'perfect_sunday', answer: 'A long walk and a longer lunch.' },
      ],
    });
    expect(res.statusCode).toBe(200);
    expect(json<MeDto>(res).profile!.prompts).toEqual([
      { promptId: 'comfort_food', question: 'My go-to comfort food', answer: 'Dal and rice, every time.' },
      { promptId: 'perfect_sunday', question: 'My idea of a perfect Sunday', answer: 'A long walk and a longer lunch.' },
    ]);
    const card = (await discover(t, a)).cards.find((c) => c.userId === b.userId)!;
    expect(card.prompts.map((p) => p.question)).toEqual(['My go-to comfort food', 'My idea of a perfect Sunday']);
  });

  it('keeps saved prompts when they are left out, and removes them when sent empty', async () => {
    const { b } = await pair();
    const city = `Promptville ${cityCounter}`;
    await saveProfile(b, city, { prompts: [{ promptId: 'ask_me_about', answer: 'Bread.' }] });
    expect((await saveProfile(b, city, { bio: 'Changed my bio only.' })).statusCode).toBe(200);
    expect((await me(b)).profile!.prompts.map((p) => p.answer)).toEqual(['Bread.']);
    // Reordering and replacing in one save.
    await saveProfile(b, city, {
      prompts: [
        { promptId: 'last_laugh', answer: 'A dog in a raincoat.' },
        { promptId: 'ask_me_about', answer: 'Sourdough.' },
      ],
    });
    expect((await me(b)).profile!.prompts.map((p) => p.promptId)).toEqual(['last_laugh', 'ask_me_about']);
    await saveProfile(b, city, { prompts: [] });
    expect((await me(b)).profile!.prompts).toEqual([]);
  });

  it('refuses links, empty or long answers, repeats, unknown prompts and more than three', async () => {
    const { b } = await pair();
    const city = `Promptville ${cityCounter}`;
    const cases: Array<[unknown, string, RegExp]> = [
      [[{ promptId: 'ask_me_about', answer: 'see www.example.com' }], 'prompts.0.answer', /links/i],
      [[{ promptId: 'ask_me_about', answer: '   ' }], 'prompts.0.answer', /write an answer/i],
      [[{ promptId: 'ask_me_about', answer: 'x'.repeat(201) }], 'prompts.0.answer', /200/],
      [[{ promptId: 'not_a_prompt', answer: 'Hi' }], 'prompts.0.promptId', /from the list/i],
      [
        [
          { promptId: 'ask_me_about', answer: 'One' },
          { promptId: 'ask_me_about', answer: 'Two' },
        ],
        'prompts',
        /only be used once/i,
      ],
      [
        ['ask_me_about', 'last_laugh', 'comfort_food', 'green_flag'].map((promptId) => ({ promptId, answer: 'Yes' })),
        'prompts',
        /at most 3/i,
      ],
    ];
    for (const [prompts, field, message] of cases) {
      const res = await saveProfile(b, city, { prompts });
      expect(res.statusCode, field).toBe(400);
      expect(json<ApiErrorBody>(res).error.fields?.[field], JSON.stringify(prompts)).toMatch(message);
    }
    // Nothing was half-saved, and the profile itself was not changed by a refused save.
    expect((await me(b)).profile!.prompts).toEqual([]);
  });

  it('accepts exactly 200 characters, counted the way the app counts them', async () => {
    const { b } = await pair();
    const res = await saveProfile(b, `Promptville ${cityCounter}`, { prompts: [{ promptId: 'green_flag', answer: 'é'.repeat(200) }] });
    expect(res.statusCode).toBe(200);
  });

  it('are in the data export and kept as report evidence; moderators see them on the account', async () => {
    const { a, b } = await pair();
    await saveProfile(b, `Promptville ${cityCounter}`, { prompts: [{ promptId: 'opinion_defend', answer: 'Something rude.' }] });
    const exp = json<{ profile: MeDto['profile'] }>(
      await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(b.token) }),
    );
    expect(exp.profile!.prompts.map((p) => p.answer)).toEqual(['Something rude.']);

    const report = await t.app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: auth(a.token),
      payload: { userId: b.userId, category: 'harassment', context: 'profile', details: 'Their prompt answer is abusive' },
    });
    expect(report.statusCode).toBe(201);
    // They change it afterwards: the report keeps what was shown.
    await saveProfile(b, `Promptville ${cityCounter}`, { prompts: [] });
    const { reportId } = json<{ reportId: string }>(report);
    const detail = json<ReportDetailDto>(
      await t.app.inject({ method: 'GET', url: `/v1/admin/reports/${reportId}`, headers: auth(moderator.token) }),
    );
    expect(detail.snapshot.prompts).toEqual([{ question: 'An opinion I’ll happily defend', answer: 'Something rude.' }]);

    await saveProfile(b, `Promptville ${cityCounter}`, { prompts: [{ promptId: 'small_win', answer: 'Fixed my bike.' }] });
    const user = json<AdminUserDetailDto>(
      await t.app.inject({ method: 'GET', url: `/v1/admin/users/${b.userId}`, headers: auth(moderator.token) }),
    );
    expect(user.profile!.prompts).toEqual([{ question: 'A small win from this week', answer: 'Fixed my bike.' }]);
  });

  it('are deleted with the account', async () => {
    const { b } = await pair();
    await saveProfile(b, `Promptville ${cityCounter}`, { prompts: [{ promptId: 'small_win', answer: 'Ran 5k.' }] });
    const res = await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: auth(b.token), payload: { password: b.password } });
    expect(res.statusCode).toBe(204);
    const left = await t.pool.query(`select 1 from profile_prompts where user_id = $1`, [b.userId]);
    expect(left.rowCount).toBe(0);
  });
});
