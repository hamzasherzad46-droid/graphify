import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiErrorBody, WheelSpinResultDto, WheelStateDto } from '@undo/shared';
import { chooseIndex, segmentsFor, WHEEL_SIZE } from '../src/wheel/routes';
import { auth, createPerson, createTestContext, json, swipe, type Person, type PersonOptions, type TestContext } from './helpers';

let t: TestContext;
let cityCounter = 0;
beforeAll(async () => {
  t = await createTestContext();
});
afterAll(async () => {
  await t.close();
});

// Each test gets its own town so people from other tests never land on its wheel.
function city(): PersonOptions {
  cityCounter += 1;
  return { city: `Wheeltown ${cityCounter}`, location: { lat: -50 + cityCounter * 5, lng: 20 } };
}
const woman = (o: PersonOptions = {}) => ({ gender: 'woman' as const, seekGenders: ['man' as const], ...o });
const man = (o: PersonOptions = {}) => ({ gender: 'man' as const, seekGenders: ['woman' as const], ...o });

async function state(ctx: TestContext, p: Person) {
  const res = await ctx.app.inject({ method: 'GET', url: '/v1/wheel', headers: auth(p.token) });
  expect(res.statusCode).toBe(200);
  return json<WheelStateDto>(res);
}

function spin(ctx: TestContext, p: Person, mode: 'compatibility' | 'random' = 'compatibility') {
  return ctx.app.inject({ method: 'POST', url: '/v1/wheel/spins', headers: auth(p.token), payload: { mode } });
}

describe('wheel allowance', () => {
  it('starts with the daily allowance and resets at the next midnight in London', async () => {
    const viewer = await createPerson(t, woman(city()));
    const s = await state(t, viewer);
    expect(s.allowance).toMatchObject({ daily: 3, used: 0, left: 3, timeZone: 'Europe/London' });
    expect(s.pending).toBeNull();
    expect(s.explanations.random).toMatch(/every slice equally likely/);
    expect(s.explanations.compatibility).toMatch(/Looks are never rated/);

    const resets = new Date(s.allowance.resetsAt);
    const hoursAway = (resets.getTime() - Date.now()) / 3_600_000;
    expect(hoursAway).toBeGreaterThan(0);
    expect(hoursAway).toBeLessThanOrEqual(25);
    const london = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(resets);
    expect(london).toBe('00:00');
  });

  it('counts only spins since midnight', async () => {
    const c = city();
    const viewer = await createPerson(t, woman(c));
    await createPerson(t, man(c));
    await t.pool.query(
      `insert into wheel_spins (user_id, mode, segments, result_index, created_at)
       values ($1, 'random', '[]', 0, now() - interval '2 days')`,
      [viewer.userId],
    );
    expect((await state(t, viewer)).allowance.used).toBe(0);
    expect((await spin(t, viewer)).statusCode).toBe(200);
    expect((await state(t, viewer)).allowance).toMatchObject({ used: 1, left: 2 });
  });

  it('refuses a spin when none are left, and never over-spends under parallel taps', async () => {
    const c = city();
    const viewer = await createPerson(t, woman(c));
    for (let i = 0; i < 4; i++) await createPerson(t, man(c));
    const results = await Promise.all(Array.from({ length: 6 }, () => spin(t, viewer, 'random')));
    const codes = results.map((r) => r.statusCode).sort();
    expect(codes).toEqual([200, 200, 200, 409, 409, 409]);
    const refused = json<ApiErrorBody>(results.find((r) => r.statusCode === 409)!);
    expect(refused.error.code).toBe('no_spins_left');
    expect(refused.error.message).toMatch(/come back at midnight, UK time/);
    const { rows } = await t.pool.query(`select count(*)::int as n from wheel_spins where user_id = $1`, [viewer.userId]);
    expect(rows[0].n).toBe(3);
  });

  it('does not count a spin when nobody fits', async () => {
    const viewer = await createPerson(t, woman(city()));
    const res = await spin(t, viewer);
    expect(res.statusCode).toBe(200);
    const body = json<WheelSpinResultDto>(res);
    expect(body.spin).toBeNull();
    expect(body.allowance.used).toBe(0);
  });
});

describe('wheel results', () => {
  it('lands on someone who passes both people’s filters, with one slice per real person', async () => {
    const c = city();
    const viewer = await createPerson(t, woman(c));
    const fits = [await createPerson(t, man(c)), await createPerson(t, man(c))];
    await createPerson(t, man({ ...c, seekGenders: ['man'] })); // does not want the viewer
    await createPerson(t, woman(c)); // not who the viewer seeks
    const blocked = await createPerson(t, man(c));
    await t.app.inject({ method: 'POST', url: '/v1/blocks', headers: auth(viewer.token), payload: { userId: blocked.userId } });

    const res = await spin(t, viewer);
    expect(res.statusCode).toBe(200);
    const { spin: s, allowance } = json<WheelSpinResultDto>(res);
    expect(s).not.toBeNull();
    expect(s!.segments).toHaveLength(2);
    expect(s!.resultIndex).toBeGreaterThanOrEqual(0);
    expect(s!.resultIndex).toBeLessThan(2);
    expect(fits.map((p) => p.userId)).toContain(s!.person.userId);
    expect(s!.person.reasons.length).toBeGreaterThan(0);
    expect(allowance).toMatchObject({ used: 1, left: 2 });
    // Slices show interests only: no names.
    for (const seg of s!.segments) expect(seg.label).not.toMatch(/Alex/);
  });

  it('keeps an undecided result until you like or pass', async () => {
    const c = city();
    const viewer = await createPerson(t, woman(c));
    const him = await createPerson(t, man(c));
    const { spin: s } = json<WheelSpinResultDto>(await spin(t, viewer, 'random'));
    expect(s!.person.userId).toBe(him.userId);
    expect(s!.person.reasons).toEqual(['Picked at random from people who match your filters']);

    const pending = (await state(t, viewer)).pending;
    expect(pending?.spinId).toBe(s!.spinId);
    expect(pending?.person.userId).toBe(him.userId);

    expect((await swipe(t, viewer, him, 'pass')).statusCode).toBe(200);
    expect((await state(t, viewer)).pending).toBeNull();
    // Passed people do not come back on the wheel.
    expect(json<WheelSpinResultDto>(await spin(t, viewer, 'random')).spin).toBeNull();
  });

  it('drops a pending result once that person blocks you', async () => {
    const c = city();
    const viewer = await createPerson(t, woman(c));
    const him = await createPerson(t, man(c));
    await spin(t, viewer);
    expect((await state(t, viewer)).pending?.person.userId).toBe(him.userId);
    await t.app.inject({ method: 'POST', url: '/v1/blocks', headers: auth(him.token), payload: { userId: viewer.userId } });
    expect((await state(t, viewer)).pending).toBeNull();
  });

  it('a like from the wheel matches like any other like', async () => {
    const c = city();
    const viewer = await createPerson(t, woman(c));
    const him = await createPerson(t, man(c));
    expect((await swipe(t, him, viewer, 'like')).statusCode).toBe(200);
    const { spin: s } = json<WheelSpinResultDto>(await spin(t, viewer));
    expect(s!.person.userId).toBe(him.userId);
    const res = await swipe(t, viewer, him, 'like');
    expect(json<{ matched: boolean }>(res).matched).toBe(true);
  });

  it('puts at most eight people on the wheel', async () => {
    const big = await createTestContext({ wheel: { dailyFreeSpins: 50, premiumDailySpins: 60, timeZone: 'Europe/London' } });
    try {
      const c = city();
      const viewer = await createPerson(big, woman(c));
      for (let i = 0; i < WHEEL_SIZE + 2; i++) await createPerson(big, man(c));
      const { spin: s } = json<WheelSpinResultDto>(await spin(big, viewer, 'random'));
      expect(s!.segments).toHaveLength(WHEEL_SIZE);
    } finally {
      await big.close();
    }
  });

  it('is in the data export', async () => {
    const c = city();
    const viewer = await createPerson(t, woman(c));
    const him = await createPerson(t, man(c));
    await spin(t, viewer, 'random');
    const res = await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(viewer.token) });
    const body = json<{ wheelSpins: Array<{ mode: string; result_user_id: string }> }>(res);
    expect(body.wheelSpins).toHaveLength(1);
    expect(body.wheelSpins[0]).toMatchObject({ mode: 'random', result_user_id: him.userId });
  });

  it('needs a finished profile', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/v1/wheel' });
    expect(res.statusCode).toBe(401);
  });
});

describe('wheel selection rules', () => {
  it('random mode gives every slice the same chance', () => {
    const people = Array.from({ length: 4 }, (_, i) => ({ score: i * 10 }));
    expect([0, 0.24, 0.25, 0.49, 0.5, 0.74, 0.75, 0.999].map((d) => chooseIndex('random', people, d))).toEqual([
      0, 0, 1, 1, 2, 2, 3, 3,
    ]);
  });

  it('compatibility mode weights slices by fit score', () => {
    const people = [{ score: 1 }, { score: 3 }];
    expect(chooseIndex('compatibility', people, 0.2)).toBe(0);
    expect(chooseIndex('compatibility', people, 0.3)).toBe(1);
    expect(chooseIndex('compatibility', people, 0.99)).toBe(1);
    // Nobody is impossible to land on, even with a zero score.
    expect(chooseIndex('compatibility', [{ score: 0 }, { score: 0 }], 0.1)).toBe(0);
  });

  it('labels slices with shared interests first and avoids repeats', () => {
    const segs = segmentsFor([
      { sharedInterests: ['coffee'], interests: ['coffee', 'hiking'] },
      { sharedInterests: ['coffee'], interests: ['coffee', 'cinema'] },
      { sharedInterests: [], interests: [] },
    ]);
    expect(segs.map((s) => s.label)).toEqual(['Coffee', 'Cinema', 'Someone new']);
    expect(segs[1]!.category).toBe('going_out');
  });
});
