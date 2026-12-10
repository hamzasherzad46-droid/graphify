import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { AGE_CONFIRMATION_PHRASE, type ApiErrorBody, type CapabilitiesDto, type MeDto } from '@undo/shared';
import {
  auth,
  createPerson,
  createTestContext,
  json,
  makeJpeg,
  multipartBody,
  passAgeCheck,
  register,
  uploadPhoto,
  verifyEmail,
  type TestContext,
} from './helpers';

let t: TestContext;
beforeAll(async () => {
  t = await createTestContext();
});
afterAll(async () => {
  await t.close();
});

const validProfile = {
  displayName: 'Sam',
  bio: 'Climbing on weekends.',
  gender: 'man',
  intent: 'dating',
  relationshipGoal: 'long_term',
  languages: ['en', 'fr'],
  interests: ['climbing', 'jazz', 'coffee'],
  countryCode: 'GB',
  city: 'Manchester',
};

async function verifiedMember(): Promise<{ token: string; email: string }> {
  const r = await register(t);
  await verifyEmail(t, r.token, r.email);
  await passAgeCheck(t, r.token);
  return r;
}

describe('capabilities', () => {
  it('reports only what really works, and flags development stand-ins', async () => {
    const caps = json<CapabilitiesDto>(await t.app.inject({ method: 'GET', url: '/v1/capabilities' }));
    expect(caps.ageAssurance).toEqual({ provider: 'development', highlyEffective: false, testMode: false });
    expect(caps.email.deliversRealEmail).toBe(false);
    expect(caps.features).toMatchObject({ discovery: true, matching: true, messaging: true, wheel: true, wheelDailySpins: 3, mutuals: true });
    expect(caps.features).toMatchObject({
      contactDiscovery: false,
      // Built but gated (docs/10-roadmap.md §10.5): off unless switched on.
      discoveryRange: false,
      sensitiveFilters: false,
      strangerChat: false,
      aiBestFriend: false,
      premium: false,
    });
    expect(caps.features.planner).toBe(true);
  });
});

describe('age check', () => {
  it('requires a verified email first', async () => {
    const r = await register(t);
    const res = await t.app.inject({ method: 'POST', url: '/v1/age/checks', headers: auth(r.token) });
    expect(res.statusCode).toBe(403);
  });

  it('labels itself as a development stand-in and requires the typed confirmation', async () => {
    const r = await register(t);
    await verifyEmail(t, r.token, r.email);
    const start = await t.app.inject({ method: 'POST', url: '/v1/age/checks', headers: auth(r.token) });
    const check = json<{ checkId: string; highlyEffective: boolean; label: string }>(start);
    expect(check.highlyEffective).toBe(false);
    expect(check.label).toMatch(/not a real verification/);
    const wrong = await t.app.inject({
      method: 'POST',
      url: `/v1/age/checks/${check.checkId}/development-confirm`,
      headers: auth(r.token),
      payload: { confirmation: 'yes' },
    });
    expect(wrong.statusCode).toBe(400);
    const ok = await t.app.inject({
      method: 'POST',
      url: `/v1/age/checks/${check.checkId}/development-confirm`,
      headers: auth(r.token),
      payload: { confirmation: AGE_CONFIRMATION_PHRASE },
    });
    const me = json<MeDto>(ok);
    expect(me.user.ageStatus).toBe('verified');
    expect(me.nextStep).toBe('profile');
    const { rows } = await t.pool.query(`select provider, method, status from age_checks where id = $1`, [check.checkId]);
    expect(rows[0]).toEqual({ provider: 'development', method: 'self_declaration_development', status: 'passed' });
  });

  it('cannot confirm someone else’s check', async () => {
    const a = await register(t);
    await verifyEmail(t, a.token, a.email);
    const b = await register(t);
    await verifyEmail(t, b.token, b.email);
    const { checkId } = json<{ checkId: string }>(await t.app.inject({ method: 'POST', url: '/v1/age/checks', headers: auth(a.token) }));
    const res = await t.app.inject({
      method: 'POST',
      url: `/v1/age/checks/${checkId}/development-confirm`,
      headers: auth(b.token),
      payload: { confirmation: AGE_CONFIRMATION_PHRASE },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('profile', () => {
  it('walks through the onboarding steps in order', async () => {
    const m = await verifiedMember();
    let me = json<MeDto>(await t.app.inject({ method: 'PUT', url: '/v1/me/profile', headers: auth(m.token), payload: validProfile }));
    expect(me.nextStep).toBe('photos');
    expect(me.profile?.languages).toEqual(['en', 'fr']);
    me = json<MeDto>(await uploadPhoto(t, m.token));
    expect(me.nextStep).toBe('preferences');
    me = json<MeDto>(
      await t.app.inject({
        method: 'PUT',
        url: '/v1/me/preferences',
        headers: auth(m.token),
        payload: { seekGenders: ['woman', 'nonbinary'], ageMin: 25, ageMax: 40, maxDistanceKm: 25 },
      }),
    );
    expect(me.nextStep).toBe('done');
    expect(me.preferences).toEqual({
      seekGenders: ['woman', 'nonbinary'],
      ageMin: 25,
      ageMax: 40,
      maxDistanceKm: 25,
      sharedLanguageOnly: false,
      relationshipGoals: [],
    });
  });

  it('rejects links in bios, unknown interests and mismatched goals', async () => {
    const m = await verifiedMember();
    const res = await t.app.inject({
      method: 'PUT',
      url: '/v1/me/profile',
      headers: auth(m.token),
      payload: { ...validProfile, bio: 'add me www.example.com', interests: ['coffee', 'jazz', 'nope'], intent: 'friendship' },
    });
    expect(res.statusCode).toBe(400);
    const fields = json<ApiErrorBody>(res).error.fields ?? {};
    expect(fields.bio).toMatch(/Links/);
    expect(fields['interests.2']).toMatch(/Unknown interest/);
    expect(fields.relationshipGoal).toMatch(/only apply to dating/);
  });

  it('rejects an age range that starts under 18', async () => {
    const m = await verifiedMember();
    const res = await t.app.inject({
      method: 'PUT',
      url: '/v1/me/preferences',
      headers: auth(m.token),
      payload: { seekGenders: ['man'], ageMin: 16, ageMax: 30, maxDistanceKm: 10 },
    });
    expect(res.statusCode).toBe(400);
  });

  it('snaps location to a 0.01° grid and can forget it', async () => {
    const p = await createPerson(t, { location: { lat: 51.507351, lng: -0.127758 } });
    const { rows } = await t.pool.query(`select lat_snapped, lng_snapped from profiles where user_id = $1`, [p.userId]);
    expect(rows[0]).toEqual({ lat_snapped: 51.51, lng_snapped: -0.13 });
    const me = json<MeDto>(await t.app.inject({ method: 'DELETE', url: '/v1/me/location', headers: auth(p.token) }));
    expect(me.profile?.hasLocation).toBe(false);
  });

  it('updates privacy settings individually', async () => {
    const p = await createPerson(t);
    const me = json<MeDto>(
      await t.app.inject({ method: 'PATCH', url: '/v1/me/privacy', headers: auth(p.token), payload: { readReceipts: false } }),
    );
    expect(me.privacy).toEqual({
      showDistance: true,
      readReceipts: false,
      typingIndicators: true,
      showActiveStatus: true,
      showAsMutual: true,
      voiceMessages: true,
    });
  });
});

describe('photos', () => {
  it('strips EXIF and GPS metadata and caps the size', async () => {
    const m = await verifiedMember();
    await t.app.inject({ method: 'PUT', url: '/v1/me/profile', headers: auth(m.token), payload: validProfile });
    const original = await makeJpeg({ width: 3000, height: 2000, withGps: true });
    expect((await sharp(original).metadata()).exif).toBeDefined();
    const me = json<MeDto>(await uploadPhoto(t, m.token, original));
    const photo = me.photos[0]!;
    expect(photo.status).toBe('approved'); // auto-approve is on in this test configuration
    const served = await fetch(photo.url.replace('http://localhost:4000', t.baseUrl));
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toBe('image/jpeg');
    const bytes = Buffer.from(await served.arrayBuffer());
    const meta = await sharp(bytes).metadata();
    expect(meta.exif).toBeUndefined();
    expect(Math.max(meta.width!, meta.height!)).toBe(1440);
  });

  it('refuses unsupported formats, tiny images and duplicates', async () => {
    const m = await verifiedMember();
    const gif = await sharp({ create: { width: 300, height: 300, channels: 3, background: '#000' } }).gif().toBuffer();
    const body = multipartBody('photo', 'a.gif', 'image/gif', gif);
    const g = await t.app.inject({ method: 'POST', url: '/v1/me/photos', headers: { ...auth(m.token), ...body.headers }, payload: body.payload });
    expect(g.statusCode).toBe(415);
    const text = multipartBody('photo', 'a.jpg', 'image/jpeg', Buffer.from('definitely not an image'));
    const tx = await t.app.inject({ method: 'POST', url: '/v1/me/photos', headers: { ...auth(m.token), ...text.headers }, payload: text.payload });
    expect(tx.statusCode).toBe(415);
    const tiny = await uploadPhoto(t, m.token, await makeJpeg({ width: 120, height: 120 }));
    expect(tiny.statusCode).toBe(422);
    const img = await makeJpeg();
    expect((await uploadPhoto(t, m.token, img)).statusCode).toBe(201);
    const dup = await uploadPhoto(t, m.token, img);
    expect(dup.statusCode).toBe(409);
    expect(json<ApiErrorBody>(dup).error.code).toBe('duplicate_photo');
  });

  it('allows six photos, reorders them and closes gaps on delete', async () => {
    const m = await verifiedMember();
    for (let i = 0; i < 6; i++) expect((await uploadPhoto(t, m.token)).statusCode).toBe(201);
    expect((await uploadPhoto(t, m.token)).statusCode).toBe(409);
    let me = json<MeDto>(await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(m.token) }));
    const ids = me.photos.map((p) => p.id);
    me = json<MeDto>(
      await t.app.inject({ method: 'PUT', url: '/v1/me/photos/order', headers: auth(m.token), payload: { photoIds: [...ids].reverse() } }),
    );
    expect(me.photos.map((p) => p.id)).toEqual([...ids].reverse());
    me = json<MeDto>(await t.app.inject({ method: 'DELETE', url: `/v1/me/photos/${ids[3]}`, headers: auth(m.token) }));
    expect(me.photos.map((p) => p.position)).toEqual([0, 1, 2, 3, 4]);
    expect(me.photos.map((p) => p.id)).not.toContain(ids[3]);
    const partial = await t.app.inject({ method: 'PUT', url: '/v1/me/photos/order', headers: auth(m.token), payload: { photoIds: [ids[0]] } });
    expect(partial.statusCode).toBe(400);
  });

  it('serves media only with a valid, unexpired signature', async () => {
    const p = await createPerson(t);
    const me = json<MeDto>(await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(p.token) }));
    const url = new URL(me.photos[0]!.url);
    const path = url.pathname;
    const exp = url.searchParams.get('exp')!;
    const sig = url.searchParams.get('sig')!;
    expect((await t.app.inject({ method: 'GET', url: `${path}?exp=${exp}&sig=${sig}` })).statusCode).toBe(200);
    expect((await t.app.inject({ method: 'GET', url: `${path}?exp=${exp}&sig=${sig.slice(0, -2)}xx` })).statusCode).toBe(403);
    expect((await t.app.inject({ method: 'GET', url: `${path}?exp=${Number(exp) + 3600}&sig=${sig}` })).statusCode).toBe(403);
    expect((await t.app.inject({ method: 'GET', url: `${path}?exp=1000&sig=${sig}` })).statusCode).toBe(403);
    expect((await t.app.inject({ method: 'GET', url: `/v1/media/../../etc/passwd?exp=${exp}&sig=${sig}` })).statusCode).toBe(404);
  });

  it('keeps photos pending when manual moderation is on', async () => {
    const manual = await createTestContext({ photoModeration: 'manual' });
    try {
      const r = await register(manual);
      await verifyEmail(manual, r.token, r.email);
      await passAgeCheck(manual, r.token);
      const me = json<MeDto>(await uploadPhoto(manual, r.token));
      expect(me.photos[0]?.status).toBe('pending');
    } finally {
      await manual.close();
    }
  });
});
