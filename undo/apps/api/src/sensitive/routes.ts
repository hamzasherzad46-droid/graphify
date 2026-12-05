import type { FastifyInstance } from 'fastify';
import {
  ETHNIC_GROUPS,
  ETHNIC_GROUP_LABELS,
  GENDERS,
  GENDER_LABELS,
  SENSITIVE_CONSENT_VERSION,
  SKIN_TONES,
  SensitiveAttributesInput,
  SensitiveConsentInput,
  SensitivePreferencesInput,
  type FairnessAuditDto,
  type FairnessGroupDto,
  type Gender,
  type SensitiveDto,
  type SkinTone,
} from '@undo/shared';
import type { Config } from '../config';
import type { AppDeps } from '../context';
import { withTransaction, type Queryable } from '../db';
import { conflict, forbidden } from '../errors';
import { parse } from '../lib/validate';
import { audit } from '../audit';
import { authOf, type Guards } from '../auth/guards';
import { RANGE } from '../discovery/range';
import { SensitiveCodec } from './blind-index';

const PURPOSE = 'sensitive_attributes';
/** Fairness counts are only shown for groups at least this big (docs/03-legal-and-regulatory.md §3.6). */
export const FAIRNESS_MIN_GROUP = 50;

const codecs = new WeakMap<Config, SensitiveCodec>();
export function codecFor(config: Config): SensitiveCodec {
  let codec = codecs.get(config);
  if (!codec) {
    codec = new SensitiveCodec(config.sensitive.indexKey);
    codecs.set(config, codec);
  }
  return codec;
}

export async function loadSensitive(db: Queryable, config: Config, userId: string): Promise<SensitiveDto> {
  const codec = codecFor(config);
  const { rows } = await db.query<{
    policy_version: string | null;
    granted_at: Date | null;
    a_eth: Buffer[] | null;
    a_tone: Buffer | null;
    p_eth: Buffer[] | null;
    p_tone: Buffer[] | null;
  }>(
    `select c.policy_version, c.granted_at, a.ethnicity as a_eth, a.skin_tone as a_tone,
            p.ethnicity as p_eth, p.skin_tone as p_tone
       from (select $1::uuid as id) me
       left join consents c on c.user_id = me.id and c.purpose = '${PURPOSE}' and c.withdrawn_at is null
       left join sensitive_attributes a on a.user_id = me.id
       left join sensitive_preferences p on p.user_id = me.id`,
    [userId],
  );
  const r = rows[0]!;
  return {
    available: config.sensitive.enabled,
    consentVersion: SENSITIVE_CONSENT_VERSION,
    consent: r.policy_version
      ? { version: r.policy_version, grantedAt: r.granted_at!.toISOString(), current: r.policy_version === SENSITIVE_CONSENT_VERSION }
      : null,
    attributes: {
      ethnicGroups: codec.decodeEthnicGroups(r.a_eth ?? []),
      skinTone: codec.decodeSkinTones(r.a_tone ? [r.a_tone] : [])[0] ?? null,
    },
    preferences: {
      ethnicGroups: codec.decodeEthnicGroups(r.p_eth ?? []),
      skinTones: codec.decodeSkinTones(r.p_tone ?? []),
    },
  };
}

/** For the data export: every consent record, plus what is held now, decoded. */
export async function exportSensitive(db: Queryable, config: Config, userId: string) {
  const consents = await db.query(
    `select purpose, policy_version, granted_at, withdrawn_at from consents where user_id = $1 order by granted_at`,
    [userId],
  );
  const now = await loadSensitive(db, config, userId);
  return {
    consents: consents.rows,
    yourEthnicGroups: now.attributes.ethnicGroups.map((g) => ETHNIC_GROUP_LABELS[g]),
    yourSkinTone: now.attributes.skinTone === null ? null : `Monk scale tone ${now.attributes.skinTone} of 10`,
    groupsYouWantToSee: now.preferences.ethnicGroups.map((g) => ETHNIC_GROUP_LABELS[g]),
    skinTonesYouWantToSee: now.preferences.skinTones.map((t) => `Monk scale tone ${t} of 10`),
    howItIsStored: 'As keyed codes (HMAC-SHA-256). Raw values are not stored; they are decoded here for you.',
  };
}

function round(n: number, places: number): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

function summarise(group: string, label: string, bands: number[]): FairnessGroupDto {
  if (bands.length < FAIRNESS_MIN_GROUP) {
    return { group, label, suppressed: true, people: null, meanBand: null, bandShares: null };
  }
  const shares = Array.from({ length: 10 }, (_, i) => round((100 * bands.filter((b) => b === i + 1).length) / bands.length, 1));
  return {
    group,
    label,
    suppressed: false,
    people: bands.length,
    meanBand: round(bands.reduce((a, b) => a + b, 0) / bands.length, 2),
    bandShares: shares,
  };
}

export function registerSensitiveRoutes(app: FastifyInstance, deps: AppDeps, guards: Guards): void {
  const { pool, config, limiter } = deps;

  function requireAvailable(): void {
    if (!config.sensitive.enabled) {
      throw forbidden('feature_off', 'Sharing ethnicity and skin tone isn’t switched on in this version of UNDO.');
    }
  }

  /** Serialises one person's changes, so parallel taps cannot leave two active consents. */
  async function lockPerson(db: Queryable, userId: string): Promise<void> {
    await db.query(`select pg_advisory_xact_lock(hashtext('sensitive:' || $1::text))`, [userId]);
  }

  async function currentConsentId(db: Queryable, userId: string): Promise<string> {
    const { rows } = await db.query<{ id: string; policy_version: string }>(
      `select id, policy_version from consents where user_id = $1 and purpose = '${PURPOSE}' and withdrawn_at is null`,
      [userId],
    );
    if (rows[0]?.policy_version !== SENSITIVE_CONSENT_VERSION) {
      throw conflict('consent_required', 'Read and agree to how these details are used first.');
    }
    return rows[0].id;
  }

  // Readable by any signed-in account (even a suspended one), so anyone can see and withdraw.
  app.get('/v1/me/sensitive', { preHandler: guards.auth }, async (req) => loadSensitive(pool, config, authOf(req).userId));

  app.post('/v1/me/sensitive/consent', { preHandler: guards.member }, async (req) => {
    requireAvailable();
    const userId = authOf(req).userId;
    await limiter.hit('sensitive', userId, 30, 3600);
    parse(SensitiveConsentInput, req.body);
    await withTransaction(pool, async (db) => {
      await lockPerson(db, userId);
      const active = await db.query<{ id: string; policy_version: string }>(
        `select id, policy_version from consents where user_id = $1 and purpose = '${PURPOSE}' and withdrawn_at is null`,
        [userId],
      );
      const old = active.rows[0];
      if (old?.policy_version === SENSITIVE_CONSENT_VERSION) return;
      // Agreeing to new wording replaces the old agreement; what was shared stays, under the new one.
      if (old) await db.query(`update consents set withdrawn_at = now() where id = $1`, [old.id]);
      const { rows } = await db.query<{ id: string }>(
        `insert into consents (user_id, purpose, policy_version) values ($1, '${PURPOSE}', $2) returning id`,
        [userId, SENSITIVE_CONSENT_VERSION],
      );
      await db.query(`update sensitive_attributes set consent_id = $2 where user_id = $1`, [userId, rows[0]!.id]);
      await db.query(`update sensitive_preferences set consent_id = $2 where user_id = $1`, [userId, rows[0]!.id]);
      await audit(db, {
        actorKind: 'user',
        actorId: userId,
        action: 'sensitive.consent_given',
        metadata: { version: SENSITIVE_CONSENT_VERSION },
      });
    });
    return loadSensitive(pool, config, userId);
  });

  app.put('/v1/me/sensitive/attributes', { preHandler: guards.member }, async (req) => {
    requireAvailable();
    const userId = authOf(req).userId;
    await limiter.hit('sensitive', userId, 30, 3600);
    const input = parse(SensitiveAttributesInput, req.body);
    const codec = codecFor(config);
    await withTransaction(pool, async (db) => {
      await lockPerson(db, userId);
      const consentId = await currentConsentId(db, userId);
      if (input.ethnicGroups.length === 0 && input.skinTone === null) {
        await db.query(`delete from sensitive_attributes where user_id = $1`, [userId]);
        return;
      }
      await db.query(
        `insert into sensitive_attributes (user_id, consent_id, ethnicity, skin_tone) values ($1, $2, $3::bytea[], $4)
         on conflict (user_id) do update set consent_id = excluded.consent_id, ethnicity = excluded.ethnicity,
           skin_tone = excluded.skin_tone, updated_at = now()`,
        [
          userId,
          consentId,
          input.ethnicGroups.map((g) => codec.ethnicGroup(g)),
          input.skinTone === null ? null : codec.skinTone(input.skinTone as SkinTone),
        ],
      );
    });
    return loadSensitive(pool, config, userId);
  });

  app.put('/v1/me/sensitive/preferences', { preHandler: guards.member }, async (req) => {
    requireAvailable();
    const userId = authOf(req).userId;
    await limiter.hit('sensitive', userId, 30, 3600);
    const input = parse(SensitivePreferencesInput, req.body);
    const codec = codecFor(config);
    // Choosing every option is the same as having no preference, so it is stored as none.
    const groups = input.ethnicGroups.length === ETHNIC_GROUPS.length ? [] : input.ethnicGroups;
    const tones = input.skinTones.length === SKIN_TONES.length ? [] : input.skinTones;
    await withTransaction(pool, async (db) => {
      await lockPerson(db, userId);
      const consentId = await currentConsentId(db, userId);
      if (groups.length === 0 && tones.length === 0) {
        await db.query(`delete from sensitive_preferences where user_id = $1`, [userId]);
        return;
      }
      await db.query(
        `insert into sensitive_preferences (user_id, consent_id, ethnicity, skin_tone) values ($1, $2, $3::bytea[], $4::bytea[])
         on conflict (user_id) do update set consent_id = excluded.consent_id, ethnicity = excluded.ethnicity,
           skin_tone = excluded.skin_tone, updated_at = now()`,
        [userId, consentId, groups.map((g) => codec.ethnicGroup(g)), tones.map((t) => codec.skinTone(t as SkinTone))],
      );
    });
    return loadSensitive(pool, config, userId);
  });

  // Withdrawal always works, even when the feature is switched off, and deletes everything shared.
  app.delete('/v1/me/sensitive', { preHandler: guards.auth }, async (req) => {
    const userId = authOf(req).userId;
    await withTransaction(pool, async (db) => {
      await lockPerson(db, userId);
      await db.query(`delete from sensitive_attributes where user_id = $1`, [userId]);
      await db.query(`delete from sensitive_preferences where user_id = $1`, [userId]);
      const withdrawn = await db.query(
        `update consents set withdrawn_at = now() where user_id = $1 and purpose = '${PURPOSE}' and withdrawn_at is null`,
        [userId],
      );
      if (withdrawn.rowCount) {
        await audit(db, { actorKind: 'user', actorId: userId, action: 'sensitive.consent_withdrawn' });
      }
    });
    return loadSensitive(pool, config, userId);
  });

  // Band spread by gender and by consented ethnic group, for the fairness review. Aggregates only.
  app.get('/v1/admin/fairness', { preHandler: guards.admin }, async (req): Promise<FairnessAuditDto> => {
    const auth = authOf(req);
    const codec = codecFor(config);
    const { rows } = await pool.query<{ band: number; gender: Gender; ethnicity: Buffer[] | null }>(
      `select ds.band, p.gender, sa.ethnicity
         from discovery_stats ds
         join users u on u.id = ds.user_id and u.status = 'active'
         join profiles p on p.user_id = ds.user_id
         left join sensitive_attributes sa on sa.user_id = ds.user_id
           and exists (select 1 from consents c where c.id = sa.consent_id and c.withdrawn_at is null)
        where ds.score is not null`,
    );
    const byGender = GENDERS.map((g) => summarise(g, GENDER_LABELS[g], rows.filter((r) => r.gender === g).map((r) => r.band)));
    const byEthnicGroup = ETHNIC_GROUPS.map((g) =>
      summarise(
        g,
        ETHNIC_GROUP_LABELS[g],
        rows.filter((r) => r.ethnicity && codec.decodeEthnicGroups(r.ethnicity).includes(g)).map((r) => r.band),
      ),
    );
    await audit(pool, { actorKind: 'staff', actorId: auth.userId, action: 'fairness.viewed' });
    return {
      generatedAt: new Date().toISOString(),
      rangeEnabled: config.discoveryRange.enabled,
      minGroupSize: FAIRNESS_MIN_GROUP,
      windowDays: RANGE.windowDays,
      peopleWithBands: rows.length,
      byGender,
      byEthnicGroup,
    };
  });
}
