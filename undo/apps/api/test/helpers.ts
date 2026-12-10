import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import sharp from 'sharp';
import WebSocket from 'ws';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { AGE_CONFIRMATION_PHRASE, REALTIME_PATH, type MeDto, type ServerEvent, type SessionDto } from '@undo/shared';
import { buildApp } from '../src/app';
import type { Config } from '../src/config';
import type { AppDeps } from '../src/context';
import type { CompanionModel } from '../src/companion/model';
import type { DatingAi } from '../src/ai/model';
import type { PlacesProvider } from '../src/places/provider';
import type { EventsProvider } from '../src/irl/ticketmaster';
import { createPool } from '../src/db';
import { ConsoleMailer, MemoryMailer } from '../src/mail';
import { DatabaseStorage, LocalDiskStorage } from '../src/media/storage';
import { migrate } from '../src/migrate';
import { MemoryPubSub } from '../src/realtime/pubsub';
import { MemoryPushSender } from '../src/push/sender';
import { deriveVapidPrivateKey, vapidKeysFrom } from '../src/push/webpush';
import { MemoryRateLimiter } from '../src/rate-limit';

const ADMIN_URL = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5432/postgres';

export interface TestContext {
  app: FastifyInstance;
  deps: AppDeps;
  mailer: MemoryMailer;
  pubsub: MemoryPubSub;
  push: MemoryPushSender;
  pool: pg.Pool;
  baseUrl: string;
  close(): Promise<void>;
}

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    env: 'test',
    host: '127.0.0.1',
    port: 0,
    databaseUrl: '',
    redisUrl: null,
    appSecret: 'test-secret-that-is-definitely-longer-than-32-chars',
    publicApiUrl: 'http://localhost:4000',
    corsOrigins: ['http://localhost:8081'],
    mail: { transport: 'console', smtpUrl: null, from: 'UNDO <test@example.com>' },
    ageAssuranceProvider: 'development',
    ageIdentity: null,
    media: { storage: 'local', localDir: '' },
    photoModeration: 'auto_approve_development',
    webAppDir: null,
    previewPassword: null,
    demoAccountsLikeBack: false,
    // Off by default so other suites can use staff endpoints directly; test/console.test.ts turns it on.
    staffTwoStep: false,
    wheel: { dailyFreeSpins: 3, premiumDailySpins: 6, timeZone: 'Europe/London' },
    premium: { stripe: null },
    discoveryRange: { enabled: false, minPopulation: 100, fairnessReview: null },
    sensitive: { enabled: false, indexKey: Buffer.alloc(32, 7), dedicatedKey: true, signoff: null },
    push: {
      keys: vapidKeysFrom(deriveVapidPrivateKey('test-secret-that-is-definitely-longer-than-32-chars')),
      subject: 'mailto:push@example.com',
      dedicatedKey: false,
      allowLocalEndpoints: false,
    },
    companion: {
      enabled: false,
      apiKey: null,
      model: 'test-model',
      utilityModel: 'test-utility-model',
      dailyMessages: 5,
      timeZone: 'Europe/London',
      encryptionKey: Buffer.alloc(32, 9),
      dedicatedKey: true,
      signoff: null,
    },
    ai: { apiKey: null, spark: false, coach: false, sparkModel: 'test-spark-model', coachModel: 'test-coach-model' },
    places: { nominatimUrl: null, overpassUrl: null, userAgent: 'UNDO-test' },
    events: { ticketmasterKey: null, ticketmasterBase: 'http://127.0.0.1:1' },
    termsVersion: 'test',
    privacyVersion: 'test',
    trustProxy: false,
    rateLimitScale: 1000,
    logLevel: 'silent',
    ...overrides,
  };
}

/** Creates a throwaway database with the schema applied, plus an app wired to it. */
export interface TestOptions {
  /** Use the development console mailer (silenced) instead of the in-memory test mailer. */
  consoleMail?: boolean;
  /** The AI behind AI Best Friend (a scripted stand-in in tests). */
  companion?: CompanionModel;
  /** The AI behind Spark and Profile Coach (a scripted stand-in in tests). */
  ai?: DatingAi;
  /** Area search and venues (a stand-in in tests). */
  places?: PlacesProvider;
  /** Event listings (a stand-in in tests). */
  events?: EventsProvider;
}

export async function createTestContext(overrides: Partial<Config> = {}, options: TestOptions = {}): Promise<TestContext> {
  const dbName = `undo_test_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`create database ${dbName}`);
  await admin.end();

  const url = new URL(ADMIN_URL);
  url.pathname = `/${dbName}`;
  const pool = createPool(url.toString(), 10);
  await migrate(pool);

  const mediaDir = await mkdtemp(join(tmpdir(), 'undo-media-'));
  const config = testConfig({ databaseUrl: url.toString(), media: { storage: 'local', localDir: mediaDir }, ...overrides });
  const mailer = new MemoryMailer();
  const pubsub = new MemoryPubSub();
  const limiter = new MemoryRateLimiter(config.rateLimitScale);
  const storage = config.media.storage === 'database' ? new DatabaseStorage(pool) : new LocalDiskStorage(mediaDir);
  const appMailer = options.consoleMail ? new ConsoleMailer(() => undefined) : mailer;
  const push = new MemoryPushSender();
  const deps: AppDeps = { config, pool, mailer: appMailer, pubsub, limiter, storage, push, companion: options.companion ?? null, ai: options.ai ?? null, places: options.places ?? null, events: options.events ?? null };
  const app = await buildApp(deps, { logger: false });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const port = (app.server.address() as AddressInfo).port;

  return {
    app,
    deps,
    mailer,
    pubsub,
    push,
    pool,
    baseUrl: `http://127.0.0.1:${port}`,
    async close() {
      await app.close();
      await limiter.close();
      await pool.end();
      await rm(mediaDir, { recursive: true, force: true });
      const a = new pg.Client({ connectionString: ADMIN_URL });
      await a.connect();
      await a.query(`drop database if exists ${dbName} with (force)`);
      await a.end();
    },
  };
}

export function json<T = unknown>(res: LightMyRequestResponse): T {
  return res.json() as T;
}

export const auth = (token: string) => ({ authorization: `Bearer ${token}` });

let counter = 0;
export function uniqueEmail(prefix = 'person'): string {
  counter += 1;
  return `${prefix}${counter}.${randomUUID().slice(0, 8)}@example.com`;
}

/** A date of birth that makes someone exactly `age` years old today (UTC). */
export function dobForAge(age: number): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear() - age, now.getUTCMonth(), now.getUTCDate()));
  return d.toISOString().slice(0, 10);
}

export async function register(
  t: TestContext,
  opts: { email?: string; password?: string; dateOfBirth?: string } = {},
): Promise<{ token: string; email: string; password: string; me: MeDto }> {
  const email = opts.email ?? uniqueEmail();
  const password = opts.password ?? 'correct horse battery staple';
  const res = await t.app.inject({
    method: 'POST',
    url: '/v1/auth/register',
    payload: { email, password, dateOfBirth: opts.dateOfBirth ?? dobForAge(28), acceptTerms: true },
  });
  if (res.statusCode !== 201) throw new Error(`register failed: ${res.statusCode} ${res.body}`);
  const session = json<SessionDto>(res);
  return { token: session.token, email, password, me: session.me };
}

export function codeFromMail(t: TestContext, email: string): string {
  const mail = t.mailer.lastTo(email);
  const m = mail ? /\b(\d{6})\b/.exec(mail.subject) : null;
  if (!m) throw new Error(`no code mailed to ${email}`);
  return m[1]!;
}

export async function verifyEmail(t: TestContext, token: string, email: string): Promise<void> {
  const res = await t.app.inject({
    method: 'POST',
    url: '/v1/auth/email/verify',
    headers: auth(token),
    payload: { code: codeFromMail(t, email) },
  });
  if (res.statusCode !== 200) throw new Error(`verify failed: ${res.statusCode} ${res.body}`);
}

export async function passAgeCheck(t: TestContext, token: string): Promise<MeDto> {
  const start = await t.app.inject({ method: 'POST', url: '/v1/age/checks', headers: auth(token) });
  if (start.statusCode !== 200) throw new Error(`age start failed: ${start.statusCode} ${start.body}`);
  const { checkId } = json<{ checkId: string }>(start);
  const res = await t.app.inject({
    method: 'POST',
    url: `/v1/age/checks/${checkId}/development-confirm`,
    headers: auth(token),
    payload: { confirmation: AGE_CONFIRMATION_PHRASE },
  });
  if (res.statusCode !== 200) throw new Error(`age confirm failed: ${res.statusCode} ${res.body}`);
  return json<MeDto>(res);
}

let imageSeed = 0;
/** A distinct JPEG each call, optionally with EXIF GPS metadata embedded. */
export async function makeJpeg(opts: { width?: number; height?: number; withGps?: boolean } = {}): Promise<Buffer> {
  imageSeed += 1;
  const width = opts.width ?? 800;
  const height = opts.height ?? 1000;
  let img = sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: (imageSeed * 37) % 256, g: (imageSeed * 91) % 256, b: (imageSeed * 53) % 256 },
    },
  }).jpeg();
  if (opts.withGps) {
    img = img.withExif({
      IFD0: { Make: 'TestCam', Model: 'Leaky 9000' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '0/1 7/1 0/1' },
    });
  }
  return img.toBuffer();
}

export function multipartBody(field: string, filename: string, contentType: string, data: Buffer) {
  const boundary = `----undo${randomUUID().replace(/-/g, '')}`;
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return { payload: Buffer.concat([head, data, tail]), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

export async function uploadPhoto(t: TestContext, token: string, data?: Buffer): Promise<LightMyRequestResponse> {
  const body = multipartBody('photo', 'photo.jpg', 'image/jpeg', data ?? (await makeJpeg()));
  return t.app.inject({
    method: 'POST',
    url: '/v1/me/photos',
    headers: { ...auth(token), ...body.headers },
    payload: body.payload,
  });
}

export interface PersonOptions {
  name?: string;
  dateOfBirth?: string;
  gender?: 'woman' | 'man' | 'nonbinary';
  /** What they're here for. Default: relationship. */
  intents?: Array<'relationship' | 'casual' | 'friends'>;
  interests?: string[];
  languages?: string[];
  city?: string;
  countryCode?: string;
  location?: { lat: number; lng: number } | null;
  seekGenders?: Array<'woman' | 'man' | 'nonbinary'>;
  ageMin?: number;
  ageMax?: number;
  maxDistanceKm?: number;
  photo?: boolean;
}

export interface Person {
  token: string;
  email: string;
  password: string;
  userId: string;
}

/** Registers and fully onboards a person. Defaults: 28-year-old woman in London seeking men. */
export async function createPerson(t: TestContext, o: PersonOptions = {}): Promise<Person> {
  const r = await register(t, { dateOfBirth: o.dateOfBirth });
  await verifyEmail(t, r.token, r.email);
  await passAgeCheck(t, r.token);
  const profile = await t.app.inject({
    method: 'PUT',
    url: '/v1/me/profile',
    headers: auth(r.token),
    payload: {
      displayName: o.name ?? 'Alex',
      bio: 'Here for good conversation.',
      gender: o.gender ?? 'woman',
      intents: o.intents ?? ['relationship'],
      languages: o.languages ?? ['en'],
      interests: o.interests ?? ['coffee', 'hiking', 'cinema'],
      countryCode: o.countryCode ?? 'GB',
      city: o.city ?? 'London',
    },
  });
  if (profile.statusCode !== 200) throw new Error(`profile failed: ${profile.body}`);
  if (o.location !== null) {
    const loc = o.location ?? { lat: 51.5072, lng: -0.1276 };
    const res = await t.app.inject({ method: 'PUT', url: '/v1/me/location', headers: auth(r.token), payload: loc });
    if (res.statusCode !== 200) throw new Error(`location failed: ${res.body}`);
  }
  if (o.photo !== false) {
    const res = await uploadPhoto(t, r.token);
    if (res.statusCode !== 201) throw new Error(`photo failed: ${res.body}`);
  }
  const prefs = await t.app.inject({
    method: 'PUT',
    url: '/v1/me/preferences',
    headers: auth(r.token),
    payload: {
      seekGenders: o.seekGenders ?? ['man'],
      ageMin: o.ageMin ?? 18,
      ageMax: o.ageMax ?? 99,
      maxDistanceKm: o.maxDistanceKm ?? 50,
    },
  });
  if (prefs.statusCode !== 200) throw new Error(`preferences failed: ${prefs.body}`);
  return { token: r.token, email: r.email, password: r.password, userId: r.me.user.id };
}

export async function discover(t: TestContext, p: Person, mode: 'compatibility' | 'random' = 'compatibility') {
  const res = await t.app.inject({ method: 'GET', url: `/v1/discovery?mode=${mode}&limit=30`, headers: auth(p.token) });
  if (res.statusCode !== 200) throw new Error(`discovery failed: ${res.statusCode} ${res.body}`);
  return json<import('@undo/shared').DiscoveryResponseDto>(res);
}

export async function swipe(t: TestContext, p: Person, target: Person, action: 'like' | 'pass') {
  return t.app.inject({ method: 'POST', url: '/v1/swipes', headers: auth(p.token), payload: { targetId: target.userId, action } });
}

export async function makeMatch(t: TestContext, a: Person, b: Person) {
  const first = await swipe(t, a, b, 'like');
  if (first.statusCode !== 200) throw new Error(`like failed: ${first.body}`);
  const second = await swipe(t, b, a, 'like');
  const result = json<import('@undo/shared').SwipeResultDto>(second);
  if (!result.match) throw new Error(`expected a match: ${second.body}`);
  return result.match;
}

/** Opens an authenticated realtime socket and collects events. */
export async function openSocket(t: TestContext, token: string) {
  const ws = new WebSocket(`${t.baseUrl.replace('http', 'ws')}${REALTIME_PATH}`);
  const events: ServerEvent[] = [];
  const waiters: Array<{ pred: (e: ServerEvent) => boolean; resolve: (e: ServerEvent) => void }> = [];
  ws.on('message', (raw) => {
    const e = JSON.parse(raw.toString()) as ServerEvent;
    events.push(e);
    for (const w of [...waiters]) {
      if (w.pred(e)) {
        waiters.splice(waiters.indexOf(w), 1);
        w.resolve(e);
      }
    }
  });
  const closed = new Promise<{ code: number }>((resolve) => ws.on('close', (code) => resolve({ code })));
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
  const waitFor = <T extends ServerEvent['type']>(type: T, timeoutMs = 3000) =>
    new Promise<Extract<ServerEvent, { type: T }>>((resolve, reject) => {
      const found = events.find((e) => e.type === type);
      if (found) {
        events.splice(events.indexOf(found), 1);
        resolve(found as Extract<ServerEvent, { type: T }>);
        return;
      }
      const timer = setTimeout(() => reject(new Error(`timed out waiting for ${type}`)), timeoutMs);
      waiters.push({
        pred: (e) => e.type === type,
        resolve: (e) => {
          clearTimeout(timer);
          events.splice(events.indexOf(e), 1);
          resolve(e as Extract<ServerEvent, { type: T }>);
        },
      });
    });
  ws.send(JSON.stringify({ type: 'auth', token }));
  await waitFor('ready');
  return { ws, events, waitFor, closed, close: () => ws.close() };
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
