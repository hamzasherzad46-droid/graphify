import type { FastifyInstance } from 'fastify';
import {
  LocationInput,
  PreferencesInput,
  PrivacyInput,
  ProfileInput,
  SoundtrackInput,
  VisibilityInput,
  snapLocation,
  sortIntents,
} from '@undo/shared';
import type { AppDeps } from '../context';
import { audit } from '../audit';
import { HttpError } from '../errors';
import { parse } from '../lib/validate';
import { authOf, type Guards } from '../auth/guards';
import { withTransaction } from '../db';
import { loadMe } from './me';
import { replacePrompts } from './prompts';
import { replaceSongs } from './soundtrack';

export function registerProfileRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter } = deps;

  app.get('/v1/me', { preHandler: guards.auth }, async (req) => loadMe(pool, config, authOf(req).userId));

  app.put('/v1/me/profile', { preHandler: guards.member }, async (req) => {
    const auth = authOf(req);
    await limiter.hit('profile', auth.userId, 60, 3600);
    const p = parse(ProfileInput, req.body);
    await withTransaction(pool, async (tx) => {
      await tx.query(
        `insert into profiles (user_id, display_name, bio, gender, intents, languages, interests,
                               country_code, city)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         on conflict (user_id) do update set
           display_name = excluded.display_name, bio = excluded.bio, gender = excluded.gender,
           intents = excluded.intents,
           languages = excluded.languages, interests = excluded.interests,
           country_code = excluded.country_code, city = excluded.city, updated_at = now()`,
        [
          auth.userId,
          p.displayName,
          p.bio,
          p.gender,
          sortIntents(p.intents),
          p.languages,
          p.interests,
          p.countryCode,
          p.city,
        ],
      );
      // Left out (as older app versions do): the saved prompts stay as they are.
      if (p.prompts !== undefined) await replacePrompts(tx, auth.userId, p.prompts);
    });
    return loadMe(pool, config, auth.userId);
  });

  // Soundtrack: the songs the app found with Apple's search. Every link must point at Apple.
  app.put('/v1/me/soundtrack', { preHandler: guards.member }, async (req) => {
    const auth = authOf(req);
    await limiter.hit('soundtrack', auth.userId, 60, 3600);
    const { songs } = parse(SoundtrackInput, req.body);
    await withTransaction(pool, async (tx) => {
      const profile = await tx.query(`select 1 from profiles where user_id = $1 for update`, [auth.userId]);
      if (!profile.rows[0]) throw new HttpError(409, 'profile_required', 'Create your profile first.');
      await replaceSongs(tx, auth.userId, songs);
    });
    return loadMe(pool, config, auth.userId);
  });

  // Exact coordinates never reach the database: they are snapped to a 0.01° grid first.
  app.put('/v1/me/location', { preHandler: guards.member }, async (req) => {
    const auth = authOf(req);
    await limiter.hit('location', auth.userId, 30, 3600);
    const input = parse(LocationInput, req.body);
    const { lat, lng } = snapLocation(input.lat, input.lng);
    const { rowCount } = await pool.query(
      `update profiles set lat_snapped = $2, lng_snapped = $3, location_updated_at = now(), updated_at = now()
        where user_id = $1`,
      [auth.userId, lat, lng],
    );
    if (!rowCount) throw new HttpError(409, 'profile_required', 'Create your profile first.');
    return loadMe(pool, config, auth.userId);
  });

  app.delete('/v1/me/location', { preHandler: guards.member }, async (req) => {
    const auth = authOf(req);
    await pool.query(
      `update profiles set lat_snapped = null, lng_snapped = null, location_updated_at = null, updated_at = now()
        where user_id = $1`,
      [auth.userId],
    );
    return loadMe(pool, config, auth.userId);
  });

  app.put('/v1/me/preferences', { preHandler: guards.member }, async (req) => {
    const auth = authOf(req);
    const p = parse(PreferencesInput, req.body);
    // The optional filter keeps its saved value when left out (onboarding does not send it).
    await pool.query(
      `insert into discovery_preferences
         (user_id, seek_genders, age_min, age_max, max_distance_km, shared_language_only)
       values ($1, $2::gender[], $3, $4, $5, coalesce($6, false))
       on conflict (user_id) do update set seek_genders = excluded.seek_genders, age_min = excluded.age_min,
         age_max = excluded.age_max, max_distance_km = excluded.max_distance_km,
         shared_language_only = coalesce($6, discovery_preferences.shared_language_only),
         updated_at = now()`,
      [auth.userId, p.seekGenders, p.ageMin, p.ageMax, p.maxDistanceKm, p.sharedLanguageOnly ?? null],
    );
    return loadMe(pool, config, auth.userId);
  });

  app.patch('/v1/me/privacy', { preHandler: guards.auth }, async (req) => {
    const auth = authOf(req);
    const p = parse(PrivacyInput, req.body);
    await pool.query(
      `insert into privacy_settings (user_id) values ($1) on conflict (user_id) do nothing`,
      [auth.userId],
    );
    await pool.query(
      `update privacy_settings set
         show_distance = coalesce($2, show_distance),
         read_receipts = coalesce($3, read_receipts),
         typing_indicators = coalesce($4, typing_indicators),
         show_active_status = coalesce($5, show_active_status),
         mutuals_visibility = coalesce($6, mutuals_visibility),
         voice_messages = coalesce($7, voice_messages),
         allow_intros = coalesce($8, allow_intros),
         updated_at = now()
       where user_id = $1`,
      [
        auth.userId,
        p.showDistance ?? null,
        p.readReceipts ?? null,
        p.typingIndicators ?? null,
        p.showActiveStatus ?? null,
        p.showAsMutual === undefined ? null : p.showAsMutual ? 'connections' : 'off',
        p.voiceMessages ?? null,
        p.allowIntros ?? null,
      ],
    );
    return loadMe(pool, config, auth.userId);
  });

  app.put('/v1/me/visibility', { preHandler: guards.member }, async (req) => {
    const auth = authOf(req);
    const { visible } = parse(VisibilityInput, req.body);
    const { rowCount } = await pool.query(
      `update profiles set visible = $2, updated_at = now() where user_id = $1`,
      [auth.userId, visible],
    );
    if (!rowCount) throw new HttpError(409, 'profile_required', 'Create your profile first.');
    await audit(pool, { actorKind: 'user', actorId: auth.userId, action: visible ? 'profile.shown' : 'profile.hidden' });
    return loadMe(pool, config, auth.userId);
  });
}
