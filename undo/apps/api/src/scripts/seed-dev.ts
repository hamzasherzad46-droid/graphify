import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { formatConnectCode, INTERESTS, snapLocation } from '@undo/shared';
import { ConfigError, loadConfig, type Config } from '../config';
import { createPool, withTransaction } from '../db';
import { loadDotEnv } from '../env';
import { hashPassword } from '../auth/passwords';
import { processPhoto } from '../media/images';
import { createStorage } from '../media/storage';
import { migrate } from '../migrate';
import { codeFor } from '../mutuals/routes';
import { replacePrompts } from '../profiles/prompts';

/**
 * Development seed data: demo accounts near a location so discovery, matching and messaging can
 * be tried on one machine. Every account is labelled as a demo in its name and bio, uses the
 * reserved .test email domain, and the script refuses to run in production.
 *
 * Usage: npm run seed:dev -w @undo/api -- [--count 24] [--lat 51.5072 --lng -0.1276] [--city London]
 *        [--like you@example.com]   (half of the demo accounts will like that existing account)
 */
loadDotEnv();
let config: Config;
try {
  config = loadConfig(process.env);
} catch (err) {
  if (!(err instanceof ConfigError)) throw err;
  console.error(err.message);
  process.exit(1);
}
if (config.env === 'production') {
  console.error('seed:dev refuses to run in production.');
  process.exit(1);
}

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const count = Number(arg('count') ?? 24);
const lat = Number(arg('lat') ?? 51.5072);
const lng = Number(arg('lng') ?? -0.1276);
const city = arg('city') ?? 'London';
const likeEmail = arg('like');

const NAMES = ['Ava', 'Ben', 'Chloe', 'Dev', 'Ema', 'Femi', 'Grace', 'Hugo', 'Isla', 'Jay', 'Kemi', 'Leo', 'Maya', 'Nico',
  'Omar', 'Priya', 'Quinn', 'Rosa', 'Sami', 'Tara', 'Uma', 'Vik', 'Wren', 'Yusuf', 'Zara', 'Alex', 'Robin', 'Sasha'];
const GENDERS = ['woman', 'man', 'nonbinary'] as const;
/** Prompt answers for demo accounts (each gets one or two), marked as demo text. */
const DEMO_PROMPTS: Array<[string, string]> = [
  ['perfect_sunday', 'Demo answer: a long walk, then a longer lunch.'],
  ['talk_for_hours', 'Demo answer: old maps and why cities grew where they did.'],
  ['easy_first_date', 'Demo answer: coffee and a walk by the river.'],
  ['learning_now', 'Demo answer: how to make proper bread.'],
  ['ask_me_about', 'Demo answer: the best bus routes in town.'],
  ['comfort_food', 'Demo answer: anything with noodles.'],
];

/** A mix of what demo accounts are here for, so whatever tags you pick, some of them match. */
const INTENT_MIXES = [
  ['relationship', 'casual', 'friends'],
  ['relationship'],
  ['relationship', 'friends'],
  ['casual'],
  ['relationship', 'casual'],
  ['friends'],
] as const;
const PALETTE = ['#3A3DFF', '#FF5A3C', '#D4F25C', '#121216', '#9A9DFF', '#F6F3EE'];

function pick<T>(items: readonly T[], i: number): T {
  return items[i % items.length]!;
}

function shuffle<T>(items: readonly T[], seed: number): T[] {
  const a = [...items];
  let s = seed + 1;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Abstract placeholder artwork (clearly not a photo of a person). */
async function demoImage(i: number): Promise<Buffer> {
  const bg = pick(PALETTE, i);
  const fg = pick(PALETTE, i + 2);
  const accent = pick(PALETTE, i + 4);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200">
    <rect width="900" height="1200" fill="${bg}"/>
    <circle cx="${200 + ((i * 97) % 500)}" cy="${300 + ((i * 53) % 400)}" r="${180 + ((i * 31) % 120)}" fill="${fg}"/>
    <rect x="${100 + ((i * 41) % 400)}" y="${700 + ((i * 29) % 200)}" width="420" height="260" rx="40" fill="${accent}"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg().toBuffer();
}

const pool = createPool(config.databaseUrl, 2);
const storage = createStorage(config, pool);
const password = 'demo-password-123';

try {
  await migrate(pool);
  const passwordHash = await hashPassword(password);
  const created: string[] = [];

  /** Creates one fully onboarded demo account, or returns null if it already exists. */
  async function createDemo(i: number, email: string, displayName: string, visible: boolean): Promise<string | null> {
    const exists = await pool.query(`select 1 from users where email = $1`, [email]);
    if (exists.rows[0]) return null;
    const age = 21 + ((i * 7) % 24);
    const now = new Date();
    const dob = new Date(Date.UTC(now.getUTCFullYear() - age, (i * 5) % 12, 1 + ((i * 3) % 27))).toISOString().slice(0, 10);
    const intents = [...pick(INTENT_MIXES, i)];
    const gender = pick(GENDERS, i * 2 + (i % 3));
    // Scatter within roughly 8 km.
    const spot = snapLocation(lat + (((i * 37) % 15) - 7) * 0.01, lng + (((i * 53) % 21) - 10) * 0.01);
    const interests = shuffle(INTERESTS.map((x) => x.slug), i).slice(0, 4 + (i % 4));
    const image = await processPhoto(await demoImage(i));

    return withTransaction(pool, async (db) => {
      const { rows } = await db.query<{ id: string }>(
        `insert into users (email, email_verified_at, password_hash, date_of_birth, age_verified_at, terms_version, privacy_version)
         values ($1, now(), $2, $3, now(), $4, $5) returning id`,
        [email, passwordHash, dob, config.termsVersion, config.privacyVersion],
      );
      const id = rows[0]!.id;
      await db.query(
        `insert into age_checks (user_id, provider, method, status, provider_reference, completed_at)
         values ($1, 'development', 'seed_development', 'passed', $2, now())`,
        [id, randomUUID()],
      );
      await db.query(`insert into privacy_settings (user_id) values ($1)`, [id]);
      await db.query(
        `insert into profiles (user_id, display_name, bio, gender, intents, languages, interests,
                               country_code, city, lat_snapped, lng_snapped, location_updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, 'GB', $8, $9, $10, now())`,
        [
          id,
          displayName,
          `Demo account created by the development seed script. Not a real person. To reply as them, sign in as ${email} (password ${password}).`, // code added below
          gender,
          intents,
          i % 4 === 0 ? ['en', 'es'] : ['en'],
          interests,
          city,
          spot.lat,
          spot.lng,
        ],
      );
      await db.query(
        `insert into discovery_preferences (user_id, seek_genders, age_min, age_max, max_distance_km)
         values ($1, '{woman,man,nonbinary}', 18, 99, 100)`,
        [id],
      );
      const photoId = randomUUID();
      const key = `photos/${id}/${photoId}.jpg`;
      const thumb = `photos/${id}/${photoId}_thumb.jpg`;
      await storage.put(key, image.full);
      await storage.put(thumb, image.thumb);
      await db.query(
        `insert into photos (id, user_id, storage_key, thumb_key, width, height, sha256, position, moderation_status, reviewed_at)
         values ($1, $2, $3, $4, $5, $6, $7, 0, 'approved', now())`,
        [photoId, id, key, thumb, image.width, image.height, image.sha256],
      );
      const prompts = i % 3 === 2 ? [] : [pick(DEMO_PROMPTS, i), ...(i % 2 ? [pick(DEMO_PROMPTS, i + 3)] : [])];
      await replacePrompts(db, id, prompts.map(([promptId, answer]) => ({ promptId, answer })));
      if (!visible) await db.query(`update profiles set visible = false where user_id = $1`, [id]);
      return id;
    });
  }

  for (let i = 0; i < count; i++) {
    const name = pick(NAMES, i);
    const id = await createDemo(i, `demo${i + 1}.${name.toLowerCase()}@undo.test`, `Demo ${name}`, true);
    if (id) created.push(id);
  }

  // A moderator for trying the review screens. Hidden from discovery, and not a "demo%" address,
  // so it never likes anyone back.
  const moderatorEmail = 'moderator@undo.test';
  const moderatorId = await createDemo(count, moderatorEmail, 'Demo Moderator', false);
  if (moderatorId) {
    await pool.query(`insert into staff_members (user_id, role) values ($1, 'moderator') on conflict do nothing`, [moderatorId]);
    console.log(`Created moderator account ${moderatorEmail}.`);
  }
  // An admin, for trying staff management and the audit log. Both staff accounts set up two-step
  // sign-in (an authenticator app) the first time they open the console.
  const adminEmail = 'admin@undo.test';
  const adminId = await createDemo(count + 1, adminEmail, 'Demo Admin', false);
  if (adminId) {
    await pool.query(`insert into staff_members (user_id, role) values ($1, 'admin') on conflict do nothing`, [adminId]);
    console.log(`Created admin account ${adminEmail}.`);
  }

  // Mutuals: each demo account is connected to the next two (a ring), so connecting with one demo
  // shows others in Mutuals. Codes go in the bios so a tester can connect. Safe to run repeatedly.
  const demos = await pool.query<{ id: string; email: string }>(
    `select id, email from users where email like 'demo%@undo.test'
      order by (substring(email from '^demo([0-9]+)'))::int`,
  );
  const ring = demos.rows;
  for (let i = 0; i < ring.length && ring.length > 2; i++) {
    for (const step of [1, 2]) {
      const a = ring[i]!.id;
      const b = ring[(i + step) % ring.length]!.id;
      await pool.query(
        `insert into connections (user_low, user_high, requested_by, status, accepted_at)
         values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $1, 'accepted', now())
         on conflict do nothing`,
        [a, b],
      );
    }
  }
  for (const d of ring) {
    const code = formatConnectCode(await codeFor(pool, d.id));
    await pool.query(`update profiles set bio = $2 where user_id = $1`, [
      d.id,
      `Demo account created by the development seed script. Not a real person. To reply as them, sign in as ${d.email} (password ${password}). Connect code: ${code}.`,
    ]);
  }

  if (likeEmail) {
    const target = await pool.query<{ id: string }>(`select id from users where email = $1`, [likeEmail.toLowerCase()]);
    if (!target.rows[0]) {
      console.warn(`No account with email ${likeEmail}; skipping likes.`);
    } else {
      const demo = await pool.query<{ id: string }>(`select id from users where email like 'demo%@undo.test' order by email`);
      const likers = demo.rows.filter((_, i) => i % 2 === 0);
      for (const d of likers) {
        await pool.query(
          `insert into swipes (actor_id, target_id, action) values ($1, $2, 'like') on conflict do nothing`,
          [d.id, target.rows[0].id],
        );
      }
      console.log(`${likers.length} demo accounts now like ${likeEmail}; liking them back creates a match.`);
    }
  }

  console.log(`Created ${created.length} demo accounts near ${city} (${lat}, ${lng}).`);
  console.log(`Sign in as any of them with e.g. demo1.ava@undo.test / ${password}`);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
