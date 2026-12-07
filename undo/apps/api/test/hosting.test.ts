import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CapabilitiesDto, DevInboxDto, MeDto, SwipeResultDto } from '@undo/shared';
import { loadConfig } from '../src/config';
import { auth, createPerson, createTestContext, json, register, swipe, uploadPhoto, type TestContext } from './helpers';

describe('photos stored in the database', () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestContext({ media: { storage: 'database', localDir: '' } });
  });
  afterAll(() => t.close());

  it('stores, serves and deletes photo files without touching disk', async () => {
    const p = await createPerson(t, { photo: false });
    const res = await uploadPhoto(t, p.token);
    expect(res.statusCode).toBe(201);
    const photo = json<MeDto>(res).photos[0]!;
    const stored = await t.pool.query<{ n: number }>(`select count(*)::int as n from media_objects where key like $1`, [
      `photos/${p.userId}/%`,
    ]);
    expect(stored.rows[0]!.n).toBe(2);

    const path = new URL(photo.url).pathname + new URL(photo.url).search;
    const image = await t.app.inject({ method: 'GET', url: path });
    expect(image.statusCode).toBe(200);
    expect(image.headers['content-type']).toBe('image/jpeg');
    expect(image.rawPayload.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));

    const del = await t.app.inject({ method: 'DELETE', url: `/v1/me/photos/${photo.id}`, headers: auth(p.token) });
    expect(del.statusCode).toBe(200);
    const left = await t.pool.query<{ n: number }>(`select count(*)::int as n from media_objects where key like $1`, [
      `photos/${p.userId}/%`,
    ]);
    expect(left.rows[0]!.n).toBe(0);
    expect((await t.app.inject({ method: 'GET', url: path })).statusCode).toBe(404);
  });
});

describe('preview password', () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestContext({ previewPassword: 'let-me-in-please' });
  });
  afterAll(() => t.close());

  it('keeps the app and the API closed until the password is given', async () => {
    const page = await t.app.inject({ method: 'GET', url: '/discover' });
    expect(page.statusCode).toBe(403);
    expect(page.headers['content-type']).toMatch(/text\/html/);
    expect(page.body).toContain('name="password"');
    expect(page.body).toContain('value="/discover"');
    expect(page.headers['x-robots-tag']).toBe('noindex, nofollow');

    const api = await t.app.inject({ method: 'GET', url: '/v1/capabilities' });
    expect(api.statusCode).toBe(403);
    expect(api.json()).toMatchObject({ error: { code: 'preview_locked' } });

    expect((await t.app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);

    // Browsers fetch the Home Screen manifest, icons and service worker without the cookie; they
    // stay reachable (404 here only because this test serves no web app). Nothing else does.
    for (const url of ['/manifest.webmanifest', '/sw.js', '/icon-192.png', '/apple-touch-icon.png', '/badge-96.png']) {
      const res = await t.app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(404);
      expect(res.body).not.toContain('name="password"');
    }
    for (const url of ['/sw.js/x', '/icon-192.png.map', '/assets/icon.png']) {
      expect((await t.app.inject({ method: 'GET', url })).statusCode, url).toBe(403);
    }
  });

  it('refuses a wrong password and lets the right one in with a cookie', async () => {
    const form = (password: string, next: string) => ({
      method: 'POST' as const,
      url: '/_preview',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({ password, next }).toString(),
    });
    const wrong = await t.app.inject(form('nope', '/discover'));
    expect(wrong.statusCode).toBe(403);
    expect(wrong.body).toContain('That password is not right.');
    expect(wrong.headers['set-cookie']).toBeUndefined();

    const right = await t.app.inject(form('let-me-in-please', '/discover'));
    expect(right.statusCode).toBe(303);
    expect(right.headers.location).toBe('/discover');
    const cookie = String(right.headers['set-cookie']);
    expect(cookie).toMatch(/^undo_preview=[\w-]+; Path=\/; Max-Age=2592000; HttpOnly; SameSite=Lax$/);

    const api = await t.app.inject({ method: 'GET', url: '/v1/capabilities', headers: { cookie: cookie.split(';')[0]! } });
    expect(api.statusCode).toBe(200);

    const forged = await t.app.inject({ method: 'GET', url: '/v1/capabilities', headers: { cookie: 'undo_preview=forged' } });
    expect(forged.statusCode).toBe(403);
  });

  it('only ever sends people back to a page on the same site', async () => {
    for (const next of ['//evil.example/x', 'https://evil.example/', '/\\evil.example']) {
      const res = await t.app.inject({
        method: 'POST',
        url: '/_preview',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        payload: new URLSearchParams({ password: 'let-me-in-please', next }).toString(),
      });
      expect(res.headers.location).toBe('/');
    }
  });
});

describe('serving the web app', () => {
  let t: TestContext;
  let dir: string;
  const bundle = `console.log(${JSON.stringify('x'.repeat(5000))});`;
  const sound = Buffer.from(Array.from({ length: 100 }, (_, i) => i));
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'undo-web-'));
    await mkdir(join(dir, '_expo/static/js/web'), { recursive: true });
    await writeFile(join(dir, 'index.html'), '<!DOCTYPE html><title>UNDO</title><div id="root"></div>');
    await writeFile(join(dir, '_expo/static/js/web/entry-abc123.js'), bundle);
    await mkdir(join(dir, 'assets/sounds'), { recursive: true });
    await writeFile(join(dir, 'assets/sounds/tick.wav'), sound);
    await writeFile(join(dir, 'sw.js'), "self.addEventListener('push', () => {});");
    await writeFile(join(dir, 'manifest.webmanifest'), '{"name":"UNDO","display":"standalone"}');
    t = await createTestContext({ webAppDir: dir });
  });
  afterAll(async () => {
    await t.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('serves index.html for app routes and never caches it', async () => {
    for (const url of ['/', '/discover', '/chat/1234']) {
      const res = await t.app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(res.headers['cache-control']).toBe('no-cache');
      expect(res.body).toContain('<div id="root">');
    }
  });

  it('serves the service worker uncached, so a new copy is picked up, and the manifest with its own type', async () => {
    const sw = await t.app.inject({ method: 'GET', url: '/sw.js' });
    expect(sw.statusCode).toBe(200);
    expect(sw.headers['content-type']).toMatch(/^text\/javascript/);
    expect(sw.headers['cache-control']).toBe('no-cache');
    const manifest = await t.app.inject({ method: 'GET', url: '/manifest.webmanifest' });
    expect(manifest.statusCode).toBe(200);
    expect(manifest.headers['content-type']).toMatch(/^application\/manifest\+json/);
    expect(manifest.headers['cache-control']).toBe('no-cache');
  });

  it('serves hashed bundles compressed and cached for good', async () => {
    const url = '/_expo/static/js/web/entry-abc123.js';
    const zipped = await t.app.inject({ method: 'GET', url, headers: { 'accept-encoding': 'gzip, br' } });
    expect(zipped.statusCode).toBe(200);
    expect(zipped.headers['content-encoding']).toBe('gzip');
    expect(zipped.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(gunzipSync(zipped.rawPayload).toString()).toBe(bundle);
    const plain = await t.app.inject({ method: 'GET', url });
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(plain.body).toBe(bundle);
  });

  it('serves sounds as audio with byte ranges, which Safari needs before it will play them', async () => {
    const url = '/assets/sounds/tick.wav';
    const whole = await t.app.inject({ method: 'GET', url });
    expect(whole.statusCode).toBe(200);
    expect(whole.headers['content-type']).toBe('audio/wav');
    expect(whole.headers['accept-ranges']).toBe('bytes');
    expect(whole.rawPayload.equals(sound)).toBe(true);

    const part = await t.app.inject({ method: 'GET', url, headers: { range: 'bytes=10-19' } });
    expect(part.statusCode).toBe(206);
    expect(part.headers['content-range']).toBe('bytes 10-19/100');
    expect([...part.rawPayload]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);

    const probe = await t.app.inject({ method: 'GET', url, headers: { range: 'bytes=0-1' } });
    expect(probe.statusCode).toBe(206);
    expect(probe.rawPayload.length).toBe(2);

    const tail = await t.app.inject({ method: 'GET', url, headers: { range: 'bytes=-5' } });
    expect(tail.headers['content-range']).toBe('bytes 95-99/100');

    const open = await t.app.inject({ method: 'GET', url, headers: { range: 'bytes=90-' } });
    expect(open.headers['content-range']).toBe('bytes 90-99/100');

    const beyond = await t.app.inject({ method: 'GET', url, headers: { range: 'bytes=500-' } });
    expect(beyond.statusCode).toBe(416);
    expect(beyond.headers['content-range']).toBe('bytes */100');

    // Several ranges at once are answered with the whole file.
    const multi = await t.app.inject({ method: 'GET', url, headers: { range: 'bytes=0-1,5-6' } });
    expect(multi.statusCode).toBe(200);
  });

  it('keeps JSON 404s for the API and missing files, and serves nothing outside the folder', async () => {
    for (const url of ['/v1/nothing-here', '/_expo/static/js/web/missing.js', '/..%2fpackage.json', '/%2e%2e%2fpackage.json']) {
      const res = await t.app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ error: { code: 'not_found' } });
    }
    // Only files read from the folder at start-up can be served; anything else is the app's own page.
    const outside = await t.app.inject({ method: 'GET', url: '/%2e%2e/%2e%2e/etc/passwd' });
    expect(outside.body).toContain('<div id="root">');
    expect(outside.body).not.toContain('root:');
    const api = await t.app.inject({ method: 'GET', url: '/v1/capabilities' });
    expect(api.statusCode).toBe(200);
  });
});

describe('test inbox', () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestContext({}, { consoleMail: true });
  });
  afterAll(() => t.close());

  it('shows members only the emails meant for them, so they can verify without real email', async () => {
    const caps = json<CapabilitiesDto>(await t.app.inject({ method: 'GET', url: '/v1/capabilities' }));
    expect(caps.email).toEqual({ transport: 'console', deliversRealEmail: false, testInbox: true });

    const a = await register(t);
    const b = await register(t);
    const inbox = json<DevInboxDto>(await t.app.inject({ method: 'GET', url: '/v1/dev/inbox', headers: auth(a.token) }));
    expect(inbox.messages).toHaveLength(1);
    const code = /\b(\d{6})\b/.exec(inbox.messages[0]!.subject)?.[1];
    expect(code).toMatch(/^\d{6}$/);

    // Each person sees exactly their own one email, never the other's.
    const other = json<DevInboxDto>(await t.app.inject({ method: 'GET', url: '/v1/dev/inbox', headers: auth(b.token) }));
    expect(other.messages).toHaveLength(1);

    const verified = await t.app.inject({
      method: 'POST',
      url: '/v1/auth/email/verify',
      headers: auth(a.token),
      payload: { code },
    });
    expect(verified.statusCode).toBe(200);
    expect(json<MeDto>(verified).user.emailVerified).toBe(true);

    expect((await t.app.inject({ method: 'GET', url: '/v1/dev/inbox' })).statusCode).toBe(401);
  });

  it('does not exist when email is delivered for real', async () => {
    const real = await createTestContext();
    try {
      const p = await register(real);
      const res = await real.app.inject({ method: 'GET', url: '/v1/dev/inbox', headers: auth(p.token) });
      expect(res.statusCode).toBe(404);
      const caps = json<CapabilitiesDto>(await real.app.inject({ method: 'GET', url: '/v1/capabilities' }));
      expect(caps.email.testInbox).toBe(false);
    } finally {
      await real.close();
    }
  });
});

describe('demo accounts liking back', () => {
  it('matches straight away with a seeded demo account only when switched on', async () => {
    for (const on of [true, false]) {
      const t = await createTestContext({ demoAccountsLikeBack: on });
      try {
        const where = { city: 'Demotown', location: { lat: 10, lng: 10 } };
        const tester = await createPerson(t, { ...where, gender: 'woman', seekGenders: ['man'] });
        const demo = await createPerson(t, { ...where, gender: 'man', seekGenders: ['woman'], name: 'Demo Ben' });
        const person = await createPerson(t, { ...where, gender: 'man', seekGenders: ['woman'], name: 'Real Ray' });
        await t.pool.query(`update users set email = 'demo99.ben@undo.test' where id = $1`, [demo.userId]);

        const withDemo = json<SwipeResultDto>(await swipe(t, tester, demo, 'like'));
        expect(withDemo.matched).toBe(on);
        // Real people never like anyone back automatically.
        const withPerson = json<SwipeResultDto>(await swipe(t, tester, person, 'like'));
        expect(withPerson.matched).toBe(false);
        const caps = json<CapabilitiesDto>(await t.app.inject({ method: 'GET', url: '/v1/capabilities' }));
        expect(caps.demoAccountsLikeBack).toBe(on);
      } finally {
        await t.close();
      }
    }
  });
});

describe('hosting configuration', () => {
  const base = { DATABASE_URL: 'postgres://localhost/undo', APP_SECRET: 'x'.repeat(40) };

  it('uses the address Render provides when no public URL is set, and ignores blank values', () => {
    expect(loadConfig({ ...base, RENDER_EXTERNAL_URL: 'https://undo-test.onrender.com' }).publicApiUrl).toBe(
      'https://undo-test.onrender.com',
    );
    expect(
      loadConfig({ ...base, PUBLIC_API_URL: 'https://api.example.com', RENDER_EXTERNAL_URL: 'https://x.onrender.com' })
        .publicApiUrl,
    ).toBe('https://api.example.com');
    const blank = loadConfig({ ...base, PUBLIC_API_URL: '', WEB_APP_DIR: ' ', PREVIEW_PASSWORD: '' });
    expect(blank.publicApiUrl).toBe('http://localhost:4000');
    expect(blank.webAppDir).toBeNull();
    expect(blank.previewPassword).toBeNull();
  });

  it('rejects a short preview password', () => {
    expect(() => loadConfig({ ...base, PREVIEW_PASSWORD: 'short' })).toThrow(/PREVIEW_PASSWORD/);
  });

  it('refuses to start without a preview password when one is required', () => {
    expect(() => loadConfig({ ...base, REQUIRE_PREVIEW_PASSWORD: 'true' })).toThrow(/PREVIEW_PASSWORD is required/);
    expect(() => loadConfig({ ...base, REQUIRE_PREVIEW_PASSWORD: 'true', PREVIEW_PASSWORD: '   ' })).toThrow(/PREVIEW_PASSWORD is required/);
    expect(loadConfig({ ...base, REQUIRE_PREVIEW_PASSWORD: 'true', PREVIEW_PASSWORD: 'long-enough-pass' }).previewPassword).toBe(
      'long-enough-pass',
    );
  });

  it('refuses database photo storage and demo like-backs in production', () => {
    let problems: string[] = [];
    try {
      loadConfig({ ...base, NODE_ENV: 'production', MEDIA_STORAGE: 'database', DEMO_ACCOUNTS_LIKE_BACK: 'true' });
    } catch (err) {
      problems = (err as { problems: string[] }).problems;
    }
    expect(problems.join('\n')).toMatch(/MEDIA_STORAGE=database/);
    expect(problems.join('\n')).toMatch(/DEMO_ACCOUNTS_LIKE_BACK/);
    expect(problems.join('\n')).not.toMatch(/MEDIA_STORAGE=local/);
  });
});
