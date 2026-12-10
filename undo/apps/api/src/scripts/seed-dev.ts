import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { formatConnectCode, INTERESTS, snapLocation, type SongInput } from '@undo/shared';
import { ConfigError, loadConfig, type Config } from '../config';
import { createPool, withTransaction } from '../db';
import { loadDotEnv } from '../env';
import { hashPassword } from '../auth/passwords';
import { processPhoto } from '../media/images';
import { createStorage } from '../media/storage';
import { migrate } from '../migrate';
import { codeFor } from '../mutuals/routes';
import { replacePrompts } from '../profiles/prompts';
import { replaceSongs } from '../profiles/soundtrack';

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

/**
 * Real songs for demo soundtracks, copied from Apple's iTunes Search API (GB store) in December
 * 2026. Previews and cover art are Apple's; if Apple moves a clip, that demo song stops playing.
 */
const DEMO_SONGS: SongInput[] = [
  {
    trackId: 663097965,
    artistId: 62820413,
    title: "Do I Wanna Know?",
    artist: "Arctic Monkeys",
    album: "AM",
    genre: "Alternative",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/69/9c/b5/699cb5d6-115c-ff73-9d26-e57ea4350d72/887828031795.png/300x300bb.jpg",
    previewUrl: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/71/cb/ba/71cbbaa1-016b-0e73-dfc2-9f4ede9ddfc0/mzaf_16266777024198047150.plus.aac.p.m4a",
    appleMusicUrl: "https://music.apple.com/gb/album/do-i-wanna-know/663097964?i=663097965&uo=4",
  },
  {
    trackId: 111153391,
    artistId: 62820413,
    title: "I Bet You Look Good on the Dancefloor",
    artist: "Arctic Monkeys",
    album: "Whatever People Say I Am, That's What I'm Not",
    genre: "Alternative",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Features125/v4/cf/9b/96/cf9b9637-f619-eceb-5382-e9b4d44e74fb/dj.npwkgmai.jpg/300x300bb.jpg",
    previewUrl: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/fe/1e/04/fe1e0418-bb71-7d68-d54b-1cb7a65eb89b/mzaf_17247549451194532748.plus.aac.p.m4a",
    appleMusicUrl: "https://music.apple.com/gb/album/i-bet-you-look-good-on-the-dancefloor/111153953?i=111153391&uo=4",
  },
  {
    trackId: 6814997425,
    artistId: 159260351,
    title: "Patient Zero",
    artist: "Taylor Swift",
    album: "The Life of a Showgirl: The Encore",
    genre: "Pop",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/a0/dd/fd/a0ddfd72-ee9e-f046-6466-a5dbefc696fa/26UM1IM21436.rgb.jpg/300x300bb.jpg",
    previewUrl: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/db/e7/50/dbe750f6-2ca3-d653-06cc-d610343c8ccf/mzaf_2287096821380446766.plus.aac.p.m4a",
    appleMusicUrl: "https://music.apple.com/gb/album/patient-zero/6814997249?i=6814997425&uo=4",
  },
  {
    trackId: 1452879748,
    artistId: 159260351,
    title: "Love Story",
    artist: "Taylor Swift",
    album: "Fearless (Platinum Edition)",
    genre: "Country",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/9a/5b/4f/9a5b4f88-ef7e-093c-48bd-ce3fb72fa7dc/09UMGIM38836.rgb.jpg/300x300bb.jpg",
    previewUrl: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/6d/56/96/6d569608-914f-1d41-7796-6a679d258468/mzaf_14908337953300182278.plus.aac.p.m4a",
    appleMusicUrl: "https://music.apple.com/gb/album/love-story/1452879607?i=1452879748&uo=4",
  },
  {
    trackId: 1623677811,
    artistId: 591899010,
    title: "Last Last",
    artist: "Burna Boy",
    album: "Love, Damini",
    genre: "Afro-fusion",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/ca/eb/31/caeb3173-eaf0-0cd5-65ea-585adfe312ba/075679745156.jpg/300x300bb.jpg",
    previewUrl: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/42/c0/0f/42c00f8b-fff6-2529-70c3-861c21143c0a/mzaf_2842108628707526245.plus.aac.p.m4a",
    appleMusicUrl: "https://music.apple.com/gb/album/last-last/1623677591?i=1623677811&uo=4",
  },
  {
    trackId: 6768469976,
    artistId: 889327,
    title: "Dai Dai",
    artist: "Shakira & Burna Boy",
    album: "Dai Dai - Single",
    genre: "Pop",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/61/49/8d/61498ded-f0dc-227d-cd1d-2051b5d9f195/196874328590.jpg/300x300bb.jpg",
    previewUrl: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/56/7a/bc/567abc01-853d-946a-a47d-e75cb69b5b13/mzaf_345300859410957179.plus.aac.p.m4a",
    appleMusicUrl: "https://music.apple.com/gb/album/dai-dai/6768469975?i=6768469976&uo=4",
  },
  {
    trackId: 1627575780,
    artistId: 883131348,
    title: "Run BTS",
    artist: "BTS",
    album: "Proof",
    genre: "K-Pop",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/f7/68/9c/f7689ce3-6d41-60cd-62d2-57a91ddf5b9d/196922067341_Cover.jpg/300x300bb.jpg",
    previewUrl: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/e5/af/24/e5af24e2-2774-9b79-65ff-1e1996e35fc0/mzaf_17704554323833805410.plus.aac.p.m4a",
    appleMusicUrl: "https://music.apple.com/gb/album/run-bts/1627573936?i=1627575780&uo=4",
  },
  {
    trackId: 1596529071,
    artistId: 883131348,
    title: "Pied Piper",
    artist: "BTS",
    album: "LOVE YOURSELF 承 'Her'",
    genre: "K-Pop",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/34/a5/93/34a59372-3ebd-ae5f-269d-4c9506864d3f/8804775083280_Cover.jpg/300x300bb.jpg",
    previewUrl: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/bb/5b/fa/bb5bfa97-ce34-b85e-c014-e2b94058ba14/mzaf_11924442532205629131.plus.aac.p.m4a",
    appleMusicUrl: "https://music.apple.com/gb/album/pied-piper/1596529064?i=1596529071&uo=4",
  },
  {
    trackId: 339006392,
    artistId: 498052,
    title: "Symphony No. 5 In C Minor, Op. 67 \"Fate\": I. Allegro Con Brio",
    artist: "London Philharmonic Orchestra & David Parry",
    album: "The 50 Greatest Pieces of Classical Music",
    genre: "Classical",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/8d/7f/fd/8d7ffd6d-1dca-7012-1859-0241a2a86033/7340027075005.jpg/300x300bb.jpg",
    previewUrl: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/dc/24/bd/dc24bd85-901a-ae82-b9cc-ed540ee6be82/mzaf_3293248537651748404.plus.aac.p.m4a",
    appleMusicUrl: "https://music.apple.com/gb/album/symphony-no-5-in-c-minor-op-67-fate-i-allegro-con-brio/339006385?i=339006392&uo=4",
  },
  {
    trackId: 1673769156,
    artistId: 394865154,
    title: "Blinded By Your Grace, Pt. 2 (feat. MNEK)",
    artist: "Stormzy",
    album: "Gang Signs & Prayer",
    genre: "Hip-Hop/Rap",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/d1/c7/a1/d1c7a1e6-dabd-786a-4307-f3b5604549cc/23UMGIM11915.rgb.jpg/300x300bb.jpg",
    previewUrl: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/48/ba/ae/48baae99-6930-abd3-49ed-8c0c391a7791/mzaf_3292740144462668627.plus.aac.p.m4a",
    appleMusicUrl: "https://music.apple.com/gb/album/blinded-by-your-grace-pt-2-feat-mnek/1673768631?i=1673769156&uo=4",
  },
  {
    trackId: 1487951535,
    artistId: 394865154,
    title: "Own It (feat. Ed Sheeran & Burna Boy)",
    artist: "Stormzy",
    album: "Heavy Is The Head",
    genre: "Hip-Hop/Rap",
    artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/6d/6c/94/6d6c94b1-dc63-df9b-40b1-f9732e463d4c/190295403003.jpg/300x300bb.jpg",
    previewUrl: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/7c/08/ae/7c08ae2e-dab2-4370-c760-f2c84bcd6deb/mzaf_16435586177967991405.plus.aac.p.m4a",
    appleMusicUrl: "https://music.apple.com/gb/album/own-it-feat-ed-sheeran-burna-boy/1487951013?i=1487951535&uo=4",
  },
];

/** Three songs for most demo accounts (every fourth has none), overlapping so music matches vary. */
function demoSongs(i: number): SongInput[] {
  if (i % 4 === 3) return [];
  const picks = [(i * 2) % DEMO_SONGS.length, (i * 2 + 1) % DEMO_SONGS.length, (i * 5 + 3) % DEMO_SONGS.length];
  return [...new Set(picks)].map((n) => DEMO_SONGS[n]!);
}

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
      // Every third demo account uses Voice First, so the voice-note opener can be tried.
      await db.query(`insert into privacy_settings (user_id, voice_messages) values ($1, $2)`, [
        id,
        i % 3 === 1 ? 'voice_first' : 'on',
      ]);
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
      await replaceSongs(db, id, demoSongs(i));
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
  // Soundtracks for demo accounts made before soundtracks existed (and for any whose songs a
  // tester removed): safe to run repeatedly.
  for (const d of ring) {
    const i = Number(/^demo([0-9]+)/.exec(d.email)![1]) - 1;
    const has = await pool.query(`select 1 from profile_songs where user_id = $1 limit 1`, [d.id]);
    if (!has.rows[0] && demoSongs(i).length) await withTransaction(pool, (db) => replaceSongs(db, d.id, demoSongs(i)));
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
