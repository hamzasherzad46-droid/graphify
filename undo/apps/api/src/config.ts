import { hkdfSync } from 'node:crypto';
import { z } from 'zod';
import { deriveVapidPrivateKey, isValidPrivateScalar, vapidKeysFrom, type VapidKeys } from './push/webpush';

export type Environment = 'development' | 'test' | 'production';

export interface Config {
  env: Environment;
  host: string;
  port: number;
  databaseUrl: string;
  redisUrl: string | null;
  appSecret: string;
  publicApiUrl: string;
  corsOrigins: string[];
  mail: { transport: 'console' | 'smtp'; smtpUrl: string | null; from: string };
  ageAssuranceProvider: 'development' | 'stripe_identity';
  /**
   * Stripe Identity (AGE_ASSURANCE_PROVIDER=stripe_identity): a photo ID checked against a live
   * selfie. The key must be allowed to read sensitive verification results (the date of birth on
   * the ID), which Stripe only gives restricted keys; see docs/05-partnerships.md.
   */
  ageIdentity: { key: string; apiBase: string; testMode: boolean } | null;
  media: { storage: 'local' | 'database'; localDir: string };
  photoModeration: 'manual' | 'auto_approve_development';
  /** Built web app (expo export output) to serve from this server, or null to serve the API only. */
  webAppDir: string | null;
  /** When set, every page and API call needs this password first (a private test copy). */
  previewPassword: string | null;
  /** Development only: seeded demo accounts like back anyone who likes them, so one person can try matching. */
  demoAccountsLikeBack: boolean;
  /** Staff must pass a second step (an authenticator app code) before using staff tools. */
  staffTwoStep: boolean;
  /** Discovery Wheel: free spins per day, reset at midnight in `timeZone`. */
  /** Wheel spins a day: `dailyFreeSpins` for everyone, `premiumDailySpins` (more) with Premium. */
  wheel: { dailyFreeSpins: number; premiumDailySpins: number; timeZone: string };
  /**
   * Premium. Bought on the web through Stripe when STRIPE_SECRET_KEY is set (with the webhook
   * secret and the prices on offer, which are read from Stripe). Without it, Premium can still be
   * given by an admin. `apiBase` exists so tests can stand in for Stripe; production refuses it.
   */
  premium: {
    stripe: {
      secretKey: string;
      webhookSecret: string;
      prices: string[];
      /** Stripe's billing-page settings to use (bpc_…); null means the ones saved in Stripe's Dashboard. */
      portalConfiguration: string | null;
      apiBase: string;
      testMode: boolean;
    } | null;
  };
  /**
   * Private discovery range (docs/01-product-analysis.md). Off unless DISCOVERY_RANGE=true;
   * production also needs the reference of the signed-off fairness review (docs/10-roadmap.md §10.5).
   * Bands stay in the middle for everyone until `minPopulation` people have enough history.
   */
  discoveryRange: { enabled: boolean; minPopulation: number; fairnessReview: string | null };
  /**
   * Consented ethnicity and skin-tone filters. Off unless SENSITIVE_FILTERS=true; production also
   * needs a dedicated blind-index key and the reference of counsel's review and the DPIA update.
   */
  sensitive: { enabled: boolean; indexKey: Buffer; dedicatedKey: boolean; signoff: string | null };
  /**
   * Web Push. The VAPID key is WEB_PUSH_VAPID_PRIVATE_KEY, or derived from APP_SECRET when unset.
   * After a key change, old subscriptions are refused by the push services and dropped, and each
   * browser subscribes again with the new key the next time UNDO is opened there.
   * `allowLocalEndpoints` lets a local test stand in for a push service; production refuses it.
   */
  push: { keys: VapidKeys; subject: string; dedicatedKey: boolean; allowLocalEndpoints: boolean };
  /**
   * AI Best Friend. Off unless COMPANION=true and ANTHROPIC_API_KEY is set. Production also needs
   * a dedicated encryption key and the reference of the §10.5 sign-off (crisis protocol tested,
   * disclosures in place, red-team results reviewed). Daily limits reset at midnight in `timeZone`.
   */
  companion: {
    enabled: boolean;
    apiKey: string | null;
    model: string;
    utilityModel: string;
    dailyMessages: number;
    timeZone: string;
    encryptionKey: Buffer;
    dedicatedKey: boolean;
    signoff: string | null;
  };
  /**
   * Spark and Profile Coach, which call Claude from this server only (never from the app). Each is
   * on when ANTHROPIC_API_KEY is set, unless SPARK=false or PROFILE_COACH=false.
   */
  ai: {
    apiKey: string | null;
    spark: boolean;
    coach: boolean;
    sparkModel: string;
    coachModel: string;
  };
  /**
   * OpenStreetMap services: Nominatim finds an area by name, Overpass suggests public venues for a
   * first meet. Both are free services with usage policies (docs/05-partnerships.md); before launch,
   * point these at a paid provider or UNDO's own servers. null switches each one off.
   */
  places: { nominatimUrl: string | null; overpassUrls: string[]; userAgent: string };
  /**
   * IRL event listings from the Ticketmaster Discovery API, on when TICKETMASTER_API_KEY is set.
   * `apiBase` exists so tests can stand in for Ticketmaster; production refuses it.
   */
  events: { ticketmasterKey: string | null; ticketmasterBase: string };
  termsVersion: string;
  privacyVersion: string;
  trustProxy: boolean;
  /** Multiplier applied to every rate limit. 1 in production; tests raise it. */
  rateLimitScale: number;
  logLevel: string;
}

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** A key given as hex (64+ characters) or base64, decoding to at least 32 bytes. */
function decodeKey(value: string): Buffer | null {
  const v = value.trim();
  const bytes = /^[0-9a-f]+$/i.test(v) && v.length % 2 === 0 ? Buffer.from(v, 'hex') : Buffer.from(v, 'base64');
  return bytes.length >= 32 ? bytes : null;
}

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().min(1).optional(),
  APP_SECRET: z.string().min(32, 'APP_SECRET must be at least 32 characters'),
  PUBLIC_API_URL: z.url().default('http://localhost:4000'),
  CORS_ORIGINS: z.string().default('http://localhost:8081'),
  MAIL_TRANSPORT: z.enum(['console', 'smtp']).default('console'),
  SMTP_URL: z.string().min(1).optional(),
  MAIL_FROM: z.string().min(3).default('UNDO <no-reply@localhost>'),
  // "development" is a self-declaration stand-in; "stripe_identity" checks a photo ID against a
  // live selfie through Stripe Identity (needs STRIPE_IDENTITY_KEY). See docs/05-partnerships.md.
  AGE_ASSURANCE_PROVIDER: z.enum(['development', 'stripe_identity']).default('development'),
  STRIPE_IDENTITY_KEY: z
    .string()
    .regex(/^(sk|rk)_(test|live)_[A-Za-z0-9]+$/, 'STRIPE_IDENTITY_KEY must be a Stripe restricted key (rk_…) or secret key (sk_…)')
    .optional(),
  MEDIA_STORAGE: z.enum(['local', 'database']).default('local'),
  MEDIA_LOCAL_DIR: z.string().default('.data/media'),
  PHOTO_MODERATION: z.enum(['manual', 'auto_approve_development']).default('manual'),
  WEB_APP_DIR: z.string().min(1).optional(),
  PREVIEW_PASSWORD: z.string().min(8, 'PREVIEW_PASSWORD must be at least 8 characters').optional(),
  REQUIRE_PREVIEW_PASSWORD: booleanString.default(false),
  DEMO_ACCOUNTS_LIKE_BACK: booleanString.default(false),
  STAFF_TWO_STEP: booleanString.default(true),
  WHEEL_DAILY_FREE_SPINS: z.coerce.number().int().min(1).max(100).default(5),
  PREMIUM_WHEEL_DAILY_SPINS: z.coerce.number().int().min(1).max(200).default(15),
  STRIPE_SECRET_KEY: z
    .string()
    .regex(/^(sk|rk)_(test|live)_[A-Za-z0-9]+$/, 'STRIPE_SECRET_KEY must be a Stripe secret or restricted key (sk_… or rk_…)')
    .optional(),
  STRIPE_WEBHOOK_SECRET: z.string().regex(/^whsec_[A-Za-z0-9]+$/, 'STRIPE_WEBHOOK_SECRET must be the endpoint’s signing secret (whsec_…)').optional(),
  STRIPE_PRICES: z
    .string()
    .optional()
    .refine(
      (v) => v === undefined || v.split(',').every((id) => /^price_[A-Za-z0-9]+$/.test(id.trim())),
      'STRIPE_PRICES must be Stripe price ids (price_…), separated by commas',
    )
    .refine((v) => v === undefined || v.split(',').length <= 6, 'STRIPE_PRICES can list up to 6 prices'),
  STRIPE_PORTAL_CONFIGURATION: z
    .string()
    .regex(/^bpc_[A-Za-z0-9]+$/, 'STRIPE_PORTAL_CONFIGURATION must be a billing portal configuration id (bpc_…)')
    .optional(),
  STRIPE_API_BASE: z.url().default('https://api.stripe.com'),
  WHEEL_TIME_ZONE: z
    .string()
    .default('Europe/London')
    .refine(isTimeZone, 'WHEEL_TIME_ZONE must be an IANA time zone such as Europe/London'),
  DISCOVERY_RANGE: booleanString.default(false),
  DISCOVERY_RANGE_MIN_POPULATION: z.coerce.number().int().min(2).max(10_000_000).default(100),
  DISCOVERY_RANGE_FAIRNESS_REVIEW: z.string().min(3).optional(),
  SENSITIVE_FILTERS: booleanString.default(false),
  SENSITIVE_INDEX_KEY: z
    .string()
    .optional()
    .refine((v) => v === undefined || decodeKey(v) !== null, 'SENSITIVE_INDEX_KEY must be at least 32 random bytes, as hex or base64'),
  SENSITIVE_FILTERS_SIGNOFF: z.string().min(3).optional(),
  WEB_PUSH_VAPID_PRIVATE_KEY: z
    .string()
    .optional()
    .refine(
      (v) => v === undefined || isValidPrivateScalar(Buffer.from(v.trim(), 'base64url')),
      'WEB_PUSH_VAPID_PRIVATE_KEY must be a P-256 private key: 32 bytes, base64url',
    ),
  WEB_PUSH_SUBJECT: z
    .string()
    .optional()
    .refine((v) => v === undefined || /^(mailto:\S+@\S+|https:\/\/\S+)$/.test(v), 'WEB_PUSH_SUBJECT must be a mailto: or https: address'),
  WEB_PUSH_ALLOW_LOCAL_ENDPOINTS: booleanString.default(false),
  ANTHROPIC_API_KEY: z.string().min(10).optional(),
  COMPANION: booleanString.default(false),
  COMPANION_MODEL: z.string().min(3).default('claude-opus-5-5'),
  COMPANION_UTILITY_MODEL: z.string().min(3).default('claude-haiku-5-5'),
  COMPANION_DAILY_MESSAGES: z.coerce.number().int().min(1).max(1000).default(40),
  COMPANION_ENCRYPTION_KEY: z
    .string()
    .optional()
    .refine((v) => v === undefined || decodeKey(v) !== null, 'COMPANION_ENCRYPTION_KEY must be at least 32 random bytes, as hex or base64'),
  COMPANION_SIGNOFF: z.string().min(3).optional(),
  SPARK: booleanString.default(true),
  PROFILE_COACH: booleanString.default(true),
  SPARK_MODEL: z.string().min(3).default('claude-opus-5-5'),
  COACH_MODEL: z.string().min(3).default('claude-opus-5-5'),
  PLACE_SEARCH: booleanString.default(true),
  NOMINATIM_URL: z.url().default('https://nominatim.openstreetmap.org'),
  VENUE_SUGGESTIONS: booleanString.default(true),
  // One or more Overpass servers, comma separated, tried in order until one answers.
  OVERPASS_URL: z
    .string()
    .default('https://overpass-api.de/api/interpreter,https://overpass.private.coffee/api/interpreter')
    .transform((v) => v.split(',').map((u) => u.trim()).filter(Boolean))
    .pipe(z.array(z.url({ protocol: /^https$/ })).min(1, 'OVERPASS_URL needs at least one address').max(4)),
  TICKETMASTER_API_KEY: z
    .string()
    .regex(/^[A-Za-z0-9_-]{10,128}$/, 'TICKETMASTER_API_KEY must be the Consumer Key from developer.ticketmaster.com')
    .optional(),
  TICKETMASTER_API_BASE: z.url().default('https://app.ticketmaster.com'),
  TERMS_VERSION: z.string().default('2026-12-01'),
  PRIVACY_VERSION: z.string().default('2026-12-01'),
  TRUST_PROXY: booleanString.default(false),
  RATE_LIMIT_SCALE: z.coerce.number().positive().default(1),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export class ConfigError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid configuration:\n- ${problems.join('\n- ')}`);
    this.name = 'ConfigError';
  }
}

/**
 * Settings that exist so the product can be developed without vendor contracts. Production
 * must never run with them, so the server refuses to start and lists every problem at once.
 */
export function productionProblems(config: Config): string[] {
  if (config.env !== 'production') return [];
  const problems: string[] = [];
  if (config.ageAssuranceProvider === 'development') {
    problems.push(
      'AGE_ASSURANCE_PROVIDER=development is a self-declaration stand-in and is not highly effective age assurance. Integrate a certified provider before launch.',
    );
  }
  if (config.mail.transport === 'console') {
    problems.push('MAIL_TRANSPORT=console only prints emails to the log. Configure SMTP.');
  }
  if (config.media.storage === 'local') {
    problems.push('MEDIA_STORAGE=local keeps photos on one server disk. Configure object storage.');
  }
  if (config.media.storage === 'database') {
    problems.push('MEDIA_STORAGE=database keeps photos inside the database. Configure object storage.');
  }
  if (config.demoAccountsLikeBack) {
    problems.push('DEMO_ACCOUNTS_LIKE_BACK=true makes seeded demo accounts like people back. Turn it off.');
  }
  if (!config.staffTwoStep) {
    problems.push('STAFF_TWO_STEP=false lets staff use moderation tools with a password alone. Turn it on.');
  }
  if (config.photoModeration === 'auto_approve_development') {
    problems.push('PHOTO_MODERATION=auto_approve_development publishes photos without review.');
  }
  if (!config.redisUrl) {
    problems.push('REDIS_URL is required so realtime events and rate limits work across instances.');
  }
  if (config.discoveryRange.enabled && !config.discoveryRange.fairnessReview) {
    problems.push(
      'DISCOVERY_RANGE=true needs DISCOVERY_RANGE_FAIRNESS_REVIEW, the reference of the signed-off fairness review (docs/10-roadmap.md §10.5).',
    );
  }
  if (config.sensitive.enabled && !config.sensitive.dedicatedKey) {
    problems.push('SENSITIVE_FILTERS=true needs SENSITIVE_INDEX_KEY, a dedicated key held outside the database.');
  }
  if (config.sensitive.enabled && !config.sensitive.signoff) {
    problems.push(
      'SENSITIVE_FILTERS=true needs SENSITIVE_FILTERS_SIGNOFF, the reference of counsel’s review of the consent flow and the DPIA update (docs/10-roadmap.md §10.5).',
    );
  }
  if (!config.publicApiUrl.startsWith('https://')) {
    problems.push('PUBLIC_API_URL must use https in production.');
  }
  if (config.push.allowLocalEndpoints) {
    problems.push('WEB_PUSH_ALLOW_LOCAL_ENDPOINTS=true lets the server send to local addresses. It is for local testing only.');
  }
  if (config.premium.stripe?.testMode) {
    problems.push('STRIPE_SECRET_KEY is a test key: nobody would actually be charged. Use the live key in production.');
  }
  if (config.ageIdentity?.testMode) {
    problems.push('STRIPE_IDENTITY_KEY is a test key: Stripe test mode never checks a real ID. Use a live key in production.');
  }
  if (config.ageIdentity && config.ageIdentity.apiBase !== 'https://api.stripe.com') {
    problems.push('STRIPE_API_BASE is for tests only. Remove it in production.');
  }
  if (config.premium.stripe && config.premium.stripe.apiBase !== 'https://api.stripe.com') {
    problems.push('STRIPE_API_BASE is for tests only. Remove it in production.');
  }
  if (config.events.ticketmasterKey && config.events.ticketmasterBase !== 'https://app.ticketmaster.com') {
    problems.push('TICKETMASTER_API_BASE is for tests only. Remove it in production.');
  }
  if (config.companion.enabled && !config.companion.dedicatedKey) {
    problems.push('AI Best Friend needs COMPANION_ENCRYPTION_KEY, a dedicated key held outside the database.');
  }
  if (config.companion.enabled && !config.companion.signoff) {
    problems.push(
      'AI Best Friend needs COMPANION_SIGNOFF, the reference of the sign-off that the crisis protocol was tested, disclosures are in place and red-team results were reviewed (docs/10-roadmap.md §10.5). Leave COMPANION unset to run without it.',
    );
  }
  return problems;
}

/**
 * Outside production, a key derived from APP_SECRET stands in for a dedicated one, so a test copy
 * can try the filters. Production refuses this (see productionProblems).
 */
function developmentIndexKey(appSecret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', appSecret, 'undo', 'sensitive blind index v1', 32));
}

/** The same, for AI Best Friend's encryption (production refuses it). */
function developmentCompanionKey(appSecret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', appSecret, 'undo', 'companion master key v1', 32));
}

/** Treats empty values as unset, so a blank variable in a hosting dashboard falls back to the default. */
function present(value: string | undefined): string | undefined {
  return value && value.trim() ? value : undefined;
}

export function loadConfig(env: Record<string, string | undefined>): Config {
  const parsed = EnvSchema.safeParse({
    ...env,
    // On Render, the service's own https address is provided as RENDER_EXTERNAL_URL.
    PUBLIC_API_URL: present(env.PUBLIC_API_URL) ?? present(env.RENDER_EXTERNAL_URL),
    WEB_APP_DIR: present(env.WEB_APP_DIR),
    WHEEL_DAILY_FREE_SPINS: present(env.WHEEL_DAILY_FREE_SPINS),
    WHEEL_TIME_ZONE: present(env.WHEEL_TIME_ZONE),
    PREVIEW_PASSWORD: present(env.PREVIEW_PASSWORD),
    DISCOVERY_RANGE_MIN_POPULATION: present(env.DISCOVERY_RANGE_MIN_POPULATION),
    DISCOVERY_RANGE_FAIRNESS_REVIEW: present(env.DISCOVERY_RANGE_FAIRNESS_REVIEW),
    SENSITIVE_INDEX_KEY: present(env.SENSITIVE_INDEX_KEY),
    SENSITIVE_FILTERS_SIGNOFF: present(env.SENSITIVE_FILTERS_SIGNOFF),
    WEB_PUSH_VAPID_PRIVATE_KEY: present(env.WEB_PUSH_VAPID_PRIVATE_KEY),
    WEB_PUSH_SUBJECT: present(env.WEB_PUSH_SUBJECT),
    ANTHROPIC_API_KEY: present(env.ANTHROPIC_API_KEY)?.trim(),
    COMPANION: present(env.COMPANION),
    COMPANION_MODEL: present(env.COMPANION_MODEL),
    COMPANION_UTILITY_MODEL: present(env.COMPANION_UTILITY_MODEL),
    COMPANION_DAILY_MESSAGES: present(env.COMPANION_DAILY_MESSAGES),
    COMPANION_ENCRYPTION_KEY: present(env.COMPANION_ENCRYPTION_KEY),
    COMPANION_SIGNOFF: present(env.COMPANION_SIGNOFF),
    SPARK: present(env.SPARK),
    PROFILE_COACH: present(env.PROFILE_COACH),
    SPARK_MODEL: present(env.SPARK_MODEL),
    COACH_MODEL: present(env.COACH_MODEL),
    PREMIUM_WHEEL_DAILY_SPINS: present(env.PREMIUM_WHEEL_DAILY_SPINS),
    STRIPE_SECRET_KEY: present(env.STRIPE_SECRET_KEY)?.trim(),
    STRIPE_IDENTITY_KEY: present(env.STRIPE_IDENTITY_KEY)?.trim(),
    STRIPE_WEBHOOK_SECRET: present(env.STRIPE_WEBHOOK_SECRET)?.trim(),
    STRIPE_PRICES: present(env.STRIPE_PRICES),
    STRIPE_PORTAL_CONFIGURATION: present(env.STRIPE_PORTAL_CONFIGURATION)?.trim(),
    STRIPE_API_BASE: present(env.STRIPE_API_BASE),
    PLACE_SEARCH: present(env.PLACE_SEARCH),
    NOMINATIM_URL: present(env.NOMINATIM_URL),
    VENUE_SUGGESTIONS: present(env.VENUE_SUGGESTIONS),
    OVERPASS_URL: present(env.OVERPASS_URL),
    TICKETMASTER_API_KEY: present(env.TICKETMASTER_API_KEY)?.trim(),
    TICKETMASTER_API_BASE: present(env.TICKETMASTER_API_BASE),
  });
  if (!parsed.success) {
    throw new ConfigError(parsed.error.issues.map((i) => `${i.path.join('.') || 'env'}: ${i.message}`));
  }
  const e = parsed.data;
  if (e.REQUIRE_PREVIEW_PASSWORD && !e.PREVIEW_PASSWORD) {
    throw new ConfigError(['PREVIEW_PASSWORD is required: this test copy must not be open to anyone who finds its address.']);
  }
  if (e.MAIL_TRANSPORT === 'smtp' && !e.SMTP_URL) {
    throw new ConfigError(['SMTP_URL is required when MAIL_TRANSPORT=smtp']);
  }
  const stripeProblems: string[] = [];
  if (e.AGE_ASSURANCE_PROVIDER === 'stripe_identity' && !e.STRIPE_IDENTITY_KEY) {
    stripeProblems.push(
      'STRIPE_IDENTITY_KEY is required with AGE_ASSURANCE_PROVIDER=stripe_identity: a Stripe restricted key that can read sensitive verification results.',
    );
  }
  if (e.STRIPE_SECRET_KEY && !e.STRIPE_WEBHOOK_SECRET) {
    stripeProblems.push('STRIPE_WEBHOOK_SECRET is required with STRIPE_SECRET_KEY: without it, payments could never switch Premium on.');
  }
  if (e.STRIPE_SECRET_KEY && !e.STRIPE_PRICES) stripeProblems.push('STRIPE_PRICES is required with STRIPE_SECRET_KEY: the prices to offer.');
  if (!e.STRIPE_SECRET_KEY && (e.STRIPE_WEBHOOK_SECRET || e.STRIPE_PRICES || e.STRIPE_PORTAL_CONFIGURATION)) {
    stripeProblems.push('STRIPE_WEBHOOK_SECRET, STRIPE_PRICES and STRIPE_PORTAL_CONFIGURATION need STRIPE_SECRET_KEY.');
  }
  if (e.PREMIUM_WHEEL_DAILY_SPINS <= e.WHEEL_DAILY_FREE_SPINS) {
    stripeProblems.push('PREMIUM_WHEEL_DAILY_SPINS must be more than WHEEL_DAILY_FREE_SPINS.');
  }
  if (stripeProblems.length) throw new ConfigError(stripeProblems);
  const config: Config = {
    env: e.NODE_ENV,
    host: e.HOST,
    port: e.PORT,
    databaseUrl: e.DATABASE_URL,
    redisUrl: e.REDIS_URL ?? null,
    appSecret: e.APP_SECRET,
    publicApiUrl: e.PUBLIC_API_URL.replace(/\/+$/, ''),
    corsOrigins: e.CORS_ORIGINS.split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    mail: { transport: e.MAIL_TRANSPORT, smtpUrl: e.SMTP_URL ?? null, from: e.MAIL_FROM },
    ageAssuranceProvider: e.AGE_ASSURANCE_PROVIDER,
    ageIdentity:
      e.AGE_ASSURANCE_PROVIDER === 'stripe_identity' && e.STRIPE_IDENTITY_KEY
        ? {
            key: e.STRIPE_IDENTITY_KEY,
            apiBase: e.STRIPE_API_BASE.replace(/\/+$/, ''),
            testMode: /^(sk|rk)_test_/.test(e.STRIPE_IDENTITY_KEY),
          }
        : null,
    media: { storage: e.MEDIA_STORAGE, localDir: e.MEDIA_LOCAL_DIR },
    photoModeration: e.PHOTO_MODERATION,
    webAppDir: e.WEB_APP_DIR ?? null,
    previewPassword: e.PREVIEW_PASSWORD ?? null,
    demoAccountsLikeBack: e.DEMO_ACCOUNTS_LIKE_BACK,
    staffTwoStep: e.STAFF_TWO_STEP,
    wheel: { dailyFreeSpins: e.WHEEL_DAILY_FREE_SPINS, premiumDailySpins: e.PREMIUM_WHEEL_DAILY_SPINS, timeZone: e.WHEEL_TIME_ZONE },
    premium: {
      stripe:
        e.STRIPE_SECRET_KEY && e.STRIPE_WEBHOOK_SECRET && e.STRIPE_PRICES
          ? {
              secretKey: e.STRIPE_SECRET_KEY,
              webhookSecret: e.STRIPE_WEBHOOK_SECRET,
              prices: [...new Set(e.STRIPE_PRICES.split(',').map((id) => id.trim()))],
              portalConfiguration: e.STRIPE_PORTAL_CONFIGURATION ?? null,
              apiBase: e.STRIPE_API_BASE.replace(/\/+$/, ''),
              testMode: /^(sk|rk)_test_/.test(e.STRIPE_SECRET_KEY),
            }
          : null,
    },
    discoveryRange: {
      enabled: e.DISCOVERY_RANGE,
      minPopulation: e.DISCOVERY_RANGE_MIN_POPULATION,
      fairnessReview: e.DISCOVERY_RANGE_FAIRNESS_REVIEW ?? null,
    },
    sensitive: {
      enabled: e.SENSITIVE_FILTERS,
      indexKey: e.SENSITIVE_INDEX_KEY ? decodeKey(e.SENSITIVE_INDEX_KEY)! : developmentIndexKey(e.APP_SECRET),
      dedicatedKey: e.SENSITIVE_INDEX_KEY !== undefined,
      signoff: e.SENSITIVE_FILTERS_SIGNOFF ?? null,
    },
    push: {
      keys: vapidKeysFrom(
        e.WEB_PUSH_VAPID_PRIVATE_KEY ? Buffer.from(e.WEB_PUSH_VAPID_PRIVATE_KEY.trim(), 'base64url') : deriveVapidPrivateKey(e.APP_SECRET),
      ),
      // Push services may use this to reach the operator. The service's own https address works.
      subject: e.WEB_PUSH_SUBJECT ?? (e.PUBLIC_API_URL.startsWith('https://') ? e.PUBLIC_API_URL.replace(/\/+$/, '') : 'mailto:push@localhost'),
      dedicatedKey: e.WEB_PUSH_VAPID_PRIVATE_KEY !== undefined,
      allowLocalEndpoints: e.WEB_PUSH_ALLOW_LOCAL_ENDPOINTS,
    },
    companion: {
      enabled: e.COMPANION && e.ANTHROPIC_API_KEY !== undefined,
      apiKey: e.ANTHROPIC_API_KEY ?? null,
      model: e.COMPANION_MODEL,
      utilityModel: e.COMPANION_UTILITY_MODEL,
      dailyMessages: e.COMPANION_DAILY_MESSAGES,
      timeZone: e.WHEEL_TIME_ZONE,
      encryptionKey: e.COMPANION_ENCRYPTION_KEY ? decodeKey(e.COMPANION_ENCRYPTION_KEY)! : developmentCompanionKey(e.APP_SECRET),
      dedicatedKey: e.COMPANION_ENCRYPTION_KEY !== undefined,
      signoff: e.COMPANION_SIGNOFF ?? null,
    },
    ai: {
      apiKey: e.ANTHROPIC_API_KEY ?? null,
      spark: e.SPARK && e.ANTHROPIC_API_KEY !== undefined,
      coach: e.PROFILE_COACH && e.ANTHROPIC_API_KEY !== undefined,
      sparkModel: e.SPARK_MODEL,
      coachModel: e.COACH_MODEL,
    },
    places: {
      nominatimUrl: e.PLACE_SEARCH ? e.NOMINATIM_URL.replace(/\/+$/, '') : null,
      overpassUrls: e.VENUE_SUGGESTIONS ? e.OVERPASS_URL : [],
      // Identifies the application to OpenStreetMap's services, as their policies ask. Never a member.
      userAgent: `UNDO/0.1 (+${e.PUBLIC_API_URL.replace(/\/+$/, '')})`,
    },
    events: {
      ticketmasterKey: e.TICKETMASTER_API_KEY ?? null,
      ticketmasterBase: e.TICKETMASTER_API_BASE.replace(/\/+$/, ''),
    },
    termsVersion: e.TERMS_VERSION,
    privacyVersion: e.PRIVACY_VERSION,
    trustProxy: e.TRUST_PROXY,
    rateLimitScale: e.RATE_LIMIT_SCALE,
    logLevel: e.LOG_LEVEL,
  };
  const problems = productionProblems(config);
  if (problems.length > 0) throw new ConfigError(problems);
  return config;
}
