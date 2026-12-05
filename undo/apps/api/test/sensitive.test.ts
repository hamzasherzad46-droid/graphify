import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SENSITIVE_CONSENT_VERSION, type ApiErrorBody, type FairnessAuditDto, type SensitiveDto } from '@undo/shared';
import { SensitiveCodec } from '../src/sensitive/blind-index';
import { auth, createPerson, createTestContext, discover, json, swipe, type Person, type PersonOptions, type TestContext } from './helpers';

let t: TestContext;
let place = 0;
beforeAll(async () => {
  t = await createTestContext({
    sensitive: { enabled: true, indexKey: Buffer.alloc(32, 7), dedicatedKey: true, signoff: null },
  });
});
afterAll(async () => {
  await t.close();
});

function town(): { city: string; location: { lat: number; lng: number } } {
  place += 1;
  return { city: `Filterton ${place}`, location: { lat: -50 + place * 5, lng: -60 } };
}
const woman = (o: PersonOptions) => ({ gender: 'woman' as const, seekGenders: ['man' as const], ...o });
const man = (o: PersonOptions) => ({ gender: 'man' as const, seekGenders: ['woman' as const], ...o });

const get = (p: Person) => t.app.inject({ method: 'GET', url: '/v1/me/sensitive', headers: auth(p.token) });
const consent = (p: Person, payload: object = { version: SENSITIVE_CONSENT_VERSION, agree: true }) =>
  t.app.inject({ method: 'POST', url: '/v1/me/sensitive/consent', headers: auth(p.token), payload });
const putAttributes = (p: Person, payload: object) =>
  t.app.inject({ method: 'PUT', url: '/v1/me/sensitive/attributes', headers: auth(p.token), payload });
const putPreferences = (p: Person, payload: object) =>
  t.app.inject({ method: 'PUT', url: '/v1/me/sensitive/preferences', headers: auth(p.token), payload });
const withdraw = (p: Person) => t.app.inject({ method: 'DELETE', url: '/v1/me/sensitive', headers: auth(p.token) });
const seen = async (p: Person) => (await discover(t, p)).cards.map((c) => c.userId);

async function share(p: Person, attributes: { ethnicGroups: string[]; skinTone: number | null }) {
  expect((await consent(p)).statusCode).toBe(200);
  const res = await putAttributes(p, attributes);
  expect(res.statusCode).toBe(200);
  return json<SensitiveDto>(res);
}

describe('the blind index', () => {
  it('round-trips values with the right key and reveals nothing with another', () => {
    const a = new SensitiveCodec(Buffer.alloc(32, 1));
    const b = new SensitiveCodec(Buffer.alloc(32, 2));
    expect(a.ethnicGroup('asian')).toHaveLength(32);
    expect(a.ethnicGroup('asian').equals(b.ethnicGroup('asian'))).toBe(false);
    expect(a.decodeEthnicGroups([a.ethnicGroup('white'), a.ethnicGroup('asian')])).toEqual(['asian', 'white']);
    expect(b.decodeEthnicGroups([a.ethnicGroup('white')])).toEqual([]);
    expect(a.decodeSkinTones([a.skinTone(10), a.skinTone(1)])).toEqual([1, 10]);
    // A skin-tone code is never read back as an ethnic group, or the other way round.
    expect(a.decodeEthnicGroups([a.skinTone(3)])).toEqual([]);
  });
});

describe('consent', () => {
  it('needs explicit agreement to the current wording before anything is shared', async () => {
    const p = await createPerson(t, woman(town()));
    const start = json<SensitiveDto>(await get(p));
    expect(start).toMatchObject({ available: true, consentVersion: SENSITIVE_CONSENT_VERSION, consent: null });

    const early = await putAttributes(p, { ethnicGroups: ['asian'], skinTone: null });
    expect(early.statusCode).toBe(409);
    expect(json<ApiErrorBody>(early).error.code).toBe('consent_required');

    expect((await consent(p, { version: '2001-01-01', agree: true })).statusCode).toBe(400);
    expect((await consent(p, { version: SENSITIVE_CONSENT_VERSION, agree: false })).statusCode).toBe(400);

    const ok = json<SensitiveDto>(await consent(p));
    expect(ok.consent).toMatchObject({ version: SENSITIVE_CONSENT_VERSION, current: true });
    // Agreeing twice keeps one record.
    expect((await consent(p)).statusCode).toBe(200);
    const { rows } = await t.pool.query(`select count(*)::int as n from consents where user_id = $1`, [p.userId]);
    expect(rows[0].n).toBe(1);
  });

  it('is refused while the feature is switched off, but withdrawing still works', async () => {
    const p = await createPerson(t, woman(town()));
    await share(p, { ethnicGroups: ['white'], skinTone: 2 });
    t.deps.config.sensitive.enabled = false;
    try {
      expect(json<SensitiveDto>(await get(p)).available).toBe(false);
      const refused = await putAttributes(p, { ethnicGroups: ['asian'], skinTone: null });
      expect(refused.statusCode).toBe(403);
      expect(json<ApiErrorBody>(refused).error.code).toBe('feature_off');
      const gone = json<SensitiveDto>(await withdraw(p));
      expect(gone).toMatchObject({ consent: null, attributes: { ethnicGroups: [], skinTone: null } });
    } finally {
      t.deps.config.sensitive.enabled = true;
    }
  });
});

describe('what you share', () => {
  it('is stored only as codes and shown back to you decoded', async () => {
    const p = await createPerson(t, woman(town()));
    const dto = await share(p, { ethnicGroups: ['black', 'white'], skinTone: 7 });
    expect(dto.attributes).toEqual({ ethnicGroups: ['black', 'white'], skinTone: 7 });

    const { rows } = await t.pool.query(`select ethnicity, skin_tone, row_to_json(a)::text as raw from sensitive_attributes a where user_id = $1`, [
      p.userId,
    ]);
    expect(rows[0].ethnicity).toHaveLength(2);
    expect(rows[0].ethnicity[0]).toBeInstanceOf(Buffer);
    expect(rows[0].skin_tone).toHaveLength(32);
    expect(rows[0].raw).not.toMatch(/black|white/i);

    expect((await putAttributes(p, { ethnicGroups: ['black', 'white', 'asian'], skinTone: null })).statusCode).toBe(400);
    expect((await putAttributes(p, { ethnicGroups: [], skinTone: 11 })).statusCode).toBe(400);

    // Sharing nothing deletes the row.
    const cleared = json<SensitiveDto>(await putAttributes(p, { ethnicGroups: [], skinTone: null }));
    expect(cleared.attributes).toEqual({ ethnicGroups: [], skinTone: null });
    const after = await t.pool.query(`select 1 from sensitive_attributes where user_id = $1`, [p.userId]);
    expect(after.rowCount).toBe(0);
  });
});

describe('filters', () => {
  it('hide only people who shared a value outside the preference, both ways', async () => {
    const where = town();
    const viewer = await createPerson(t, woman(where));
    const white = await createPerson(t, man({ ...where, name: 'White' }));
    const black = await createPerson(t, man({ ...where, name: 'Black' }));
    const unsaid = await createPerson(t, man({ ...where, name: 'Unsaid' }));
    const toneOnly = await createPerson(t, man({ ...where, name: 'Tone' }));
    await share(white, { ethnicGroups: ['white'], skinTone: null });
    await share(black, { ethnicGroups: ['black'], skinTone: null });
    await share(toneOnly, { ethnicGroups: [], skinTone: 3 });
    const everyone = [white, black, unsaid, toneOnly].map((p) => p.userId);
    expect(new Set(await seen(viewer))).toEqual(new Set(everyone));

    // Setting a preference needs consent too.
    expect((await putPreferences(viewer, { ethnicGroups: ['black'], skinTones: [] })).statusCode).toBe(409);
    expect((await consent(viewer)).statusCode).toBe(200);
    const prefs = json<SensitiveDto>(await putPreferences(viewer, { ethnicGroups: ['black'], skinTones: [] }));
    expect(prefs.preferences).toEqual({ ethnicGroups: ['black'], skinTones: [] });

    expect(new Set(await seen(viewer))).toEqual(new Set([black.userId, unsaid.userId, toneOnly.userId]));
    expect(await seen(white)).not.toContain(viewer.userId);
    // A client can't like someone the filters hide.
    expect((await swipe(t, viewer, white, 'like')).statusCode).toBe(404);

    await putPreferences(viewer, { ethnicGroups: ['black'], skinTones: [6, 7, 8] });
    expect(new Set(await seen(viewer))).toEqual(new Set([black.userId, unsaid.userId]));

    // Switched off, the filters are not applied (the data stays until the person withdraws).
    t.deps.config.sensitive.enabled = false;
    try {
      expect(new Set(await seen(viewer))).toEqual(new Set(everyone));
    } finally {
      t.deps.config.sensitive.enabled = true;
    }

    // Choosing every option is no preference at all.
    const all = json<SensitiveDto>(
      await putPreferences(viewer, { ethnicGroups: ['asian', 'black', 'mixed', 'white', 'other'], skinTones: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }),
    );
    expect(all.preferences).toEqual({ ethnicGroups: [], skinTones: [] });
    expect(new Set(await seen(viewer))).toEqual(new Set(everyone));
  });

  it('stop applying the moment consent is withdrawn, which deletes everything shared', async () => {
    const where = town();
    const viewer = await createPerson(t, woman(where));
    const other = await createPerson(t, man(where));
    await share(other, { ethnicGroups: ['asian'], skinTone: 4 });
    await share(viewer, { ethnicGroups: ['mixed'], skinTone: null });
    await putPreferences(viewer, { ethnicGroups: ['white'], skinTones: [] });
    expect(await seen(viewer)).toEqual([]);

    const gone = json<SensitiveDto>(await withdraw(viewer));
    expect(gone).toMatchObject({ consent: null, attributes: { ethnicGroups: [], skinTone: null }, preferences: { ethnicGroups: [], skinTones: [] } });
    expect(await seen(viewer)).toEqual([other.userId]);
    for (const table of ['sensitive_attributes', 'sensitive_preferences']) {
      const { rowCount } = await t.pool.query(`select 1 from ${table} where user_id = $1`, [viewer.userId]);
      expect(rowCount).toBe(0);
    }
    const log = await t.pool.query(`select action, metadata::text from audit_log where actor_id = $1 and action like 'sensitive.%' order by id`, [
      viewer.userId,
    ]);
    expect(log.rows.map((r) => r.action)).toEqual(['sensitive.consent_given', 'sensitive.consent_withdrawn']);
    expect(log.rows.map((r) => r.metadata).join()).not.toMatch(/mixed|white/);

    // The export keeps the record of consent and its withdrawal, and holds no values any more.
    const exported = (await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(viewer.token) })).json();
    expect(exported.ethnicityAndSkinTone.consents).toHaveLength(1);
    expect(exported.ethnicityAndSkinTone.consents[0].withdrawn_at).not.toBeNull();
    expect(exported.ethnicityAndSkinTone.yourEthnicGroups).toEqual([]);
  });

  it('are in the data export, decoded', async () => {
    const p = await createPerson(t, woman(town()));
    await share(p, { ethnicGroups: ['other'], skinTone: 5 });
    await putPreferences(p, { ethnicGroups: [], skinTones: [4, 5] });
    const exported = (await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(p.token) })).json();
    expect(exported.ethnicityAndSkinTone).toMatchObject({
      yourEthnicGroups: ['Other ethnic group'],
      yourSkinTone: 'Monk scale tone 5 of 10',
      groupsYouWantToSee: [],
      skinTonesYouWantToSee: ['Monk scale tone 4 of 10', 'Monk scale tone 5 of 10'],
    });
  });
});

describe('fairness audit', () => {
  it('is for admins only', async () => {
    const mod = await createPerson(t, woman(town()));
    await t.pool.query(`insert into staff_members (user_id, role) values ($1, 'moderator')`, [mod.userId]);
    const res = await t.app.inject({ method: 'GET', url: '/v1/admin/fairness', headers: auth(mod.token) });
    expect(res.statusCode).toBe(403);
    expect(json<ApiErrorBody>(res).error.code).toBe('admin_only');
  });

  it('shows band spread only for groups of at least 50, using consented data', async () => {
    const admin = await createPerson(t, woman(town()));
    await t.pool.query(`insert into staff_members (user_id, role) values ($1, 'admin')`, [admin.userId]);
    // 60 people with bands: 55 shared "black", 5 shared "white" (too few to show).
    const codec = new SensitiveCodec(t.deps.config.sensitive.indexKey);
    for (let i = 0; i < 60; i++) {
      const { rows } = await t.pool.query<{ id: string }>(
        `insert into users (email, password_hash, date_of_birth, terms_version, privacy_version)
         values ($1, 'x', '1990-01-01', 't', 't') returning id`,
        [`fair${i}@example.com`],
      );
      const id = rows[0]!.id;
      await t.pool.query(
        `insert into profiles (user_id, display_name, gender, intent, relationship_goal, languages, interests, country_code, city)
         values ($1, 'F', 'woman', 'dating', 'long_term', '{en}', '{coffee,hiking,cinema}', 'GB', 'Faircity')`,
        [id],
      );
      await t.pool.query(`insert into discovery_stats (user_id, impressions, likes, expected_likes, score, band) values ($1, 30, 10, 10, 1, $2)`, [
        id,
        (i % 10) + 1,
      ]);
      const c = await t.pool.query<{ id: string }>(
        `insert into consents (user_id, purpose, policy_version) values ($1, 'sensitive_attributes', $2) returning id`,
        [id, SENSITIVE_CONSENT_VERSION],
      );
      await t.pool.query(`insert into sensitive_attributes (user_id, consent_id, ethnicity) values ($1, $2, $3::bytea[])`, [
        id,
        c.rows[0]!.id,
        [codec.ethnicGroup(i < 55 ? 'black' : 'white')],
      ]);
    }
    const res = await t.app.inject({ method: 'GET', url: '/v1/admin/fairness', headers: auth(admin.token) });
    expect(res.statusCode).toBe(200);
    const audit = json<FairnessAuditDto>(res);
    expect(audit.minGroupSize).toBe(50);
    const women = audit.byGender.find((g) => g.group === 'woman')!;
    expect(women).toMatchObject({ suppressed: false, people: 60, meanBand: 5.5 });
    expect(women.bandShares).toHaveLength(10);
    expect(audit.byGender.find((g) => g.group === 'man')).toMatchObject({ suppressed: true, people: null, bandShares: null });
    expect(audit.byEthnicGroup.find((g) => g.group === 'black')).toMatchObject({ suppressed: false, people: 55 });
    expect(audit.byEthnicGroup.find((g) => g.group === 'white')).toMatchObject({ suppressed: true, people: null });
    const viewed = await t.pool.query(`select 1 from audit_log where actor_id = $1 and action = 'fairness.viewed'`, [admin.userId]);
    expect(viewed.rowCount).toBe(1);
  });
});
