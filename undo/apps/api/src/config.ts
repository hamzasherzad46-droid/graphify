import { z } from 'zod';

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
  ageAssuranceProvider: 'development';
  media: { storage: 'local' | 'database'; localDir: string };
  photoModeration: 'manual' | 'auto_approve_development';
  /** Built web app (expo export output) to serve from this server, or null to serve the API only. */
  webAppDir: string | null;
  /** When set, every page and API call needs this password first (a private test copy). */
  previewPassword: string | null;
  /** Development only: seeded demo accounts like back anyone who likes them, so one person can try matching. */
  demoAccountsLikeBack: boolean;
  /** Discovery Wheel: free spins per day, reset at midnight in `timeZone`. */
  wheel: { dailyFreeSpins: number; timeZone: string };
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
  // Only the development stand-in exists today. A real provider (for example Yoti or Persona)
  // needs a commercial agreement and credentials; see docs/05-partnerships.md.
  AGE_ASSURANCE_PROVIDER: z.enum(['development']).default('development'),
  MEDIA_STORAGE: z.enum(['local', 'database']).default('local'),
  MEDIA_LOCAL_DIR: z.string().default('.data/media'),
  PHOTO_MODERATION: z.enum(['manual', 'auto_approve_development']).default('manual'),
  WEB_APP_DIR: z.string().min(1).optional(),
  PREVIEW_PASSWORD: z.string().min(8, 'PREVIEW_PASSWORD must be at least 8 characters').optional(),
  REQUIRE_PREVIEW_PASSWORD: booleanString.default(false),
  DEMO_ACCOUNTS_LIKE_BACK: booleanString.default(false),
  WHEEL_DAILY_FREE_SPINS: z.coerce.number().int().min(1).max(100).default(5),
  WHEEL_TIME_ZONE: z
    .string()
    .default('Europe/London')
    .refine(isTimeZone, 'WHEEL_TIME_ZONE must be an IANA time zone such as Europe/London'),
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
  if (config.photoModeration === 'auto_approve_development') {
    problems.push('PHOTO_MODERATION=auto_approve_development publishes photos without review.');
  }
  if (!config.redisUrl) {
    problems.push('REDIS_URL is required so realtime events and rate limits work across instances.');
  }
  if (!config.publicApiUrl.startsWith('https://')) {
    problems.push('PUBLIC_API_URL must use https in production.');
  }
  return problems;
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
    media: { storage: e.MEDIA_STORAGE, localDir: e.MEDIA_LOCAL_DIR },
    photoModeration: e.PHOTO_MODERATION,
    webAppDir: e.WEB_APP_DIR ?? null,
    previewPassword: e.PREVIEW_PASSWORD ?? null,
    demoAccountsLikeBack: e.DEMO_ACCOUNTS_LIKE_BACK,
    wheel: { dailyFreeSpins: e.WHEEL_DAILY_FREE_SPINS, timeZone: e.WHEEL_TIME_ZONE },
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
