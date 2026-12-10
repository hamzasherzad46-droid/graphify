import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config';

const base = {
  DATABASE_URL: 'postgres://localhost/undo',
  APP_SECRET: 'x'.repeat(40),
};

describe('configuration', () => {
  it('loads development defaults', () => {
    const c = loadConfig(base);
    expect(c.env).toBe('development');
    expect(c.port).toBe(4000);
    expect(c.mail.transport).toBe('console');
    expect(c.photoModeration).toBe('manual');
  });

  it('reads the OpenStreetMap settings: a list of Overpass servers, https only', () => {
    const c = loadConfig(base);
    expect(c.places.overpassUrls).toEqual(['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']);
    expect(c.places.nominatimUrl).toBe('https://nominatim.openstreetmap.org');
    expect(loadConfig({ ...base, OVERPASS_URL: ' https://a.example/api/interpreter , https://b.example/api/interpreter ' }).places.overpassUrls).toEqual([
      'https://a.example/api/interpreter',
      'https://b.example/api/interpreter',
    ]);
    expect(loadConfig({ ...base, VENUE_SUGGESTIONS: 'false' }).places.overpassUrls).toEqual([]);
    expect(() => loadConfig({ ...base, OVERPASS_URL: 'http://a.example/api/interpreter' })).toThrow(ConfigError);
    expect(() => loadConfig({ ...base, OVERPASS_URL: 'not a url' })).toThrow(ConfigError);
  });

  it('rejects a short secret', () => {
    expect(() => loadConfig({ ...base, APP_SECRET: 'short' })).toThrow(ConfigError);
  });

  it('refuses to run production with any development stand-in, listing each problem', () => {
    let problems: string[] = [];
    try {
      loadConfig({ ...base, NODE_ENV: 'production', PHOTO_MODERATION: 'auto_approve_development' });
    } catch (err) {
      problems = (err as ConfigError).problems;
    }
    expect(problems).toHaveLength(6);
    expect(problems.join('\n')).toMatch(/AGE_ASSURANCE_PROVIDER=development/);
    expect(problems.join('\n')).toMatch(/MAIL_TRANSPORT=console/);
    expect(problems.join('\n')).toMatch(/MEDIA_STORAGE=local/);
    expect(problems.join('\n')).toMatch(/PHOTO_MODERATION/);
    expect(problems.join('\n')).toMatch(/REDIS_URL/);
    expect(problems.join('\n')).toMatch(/https/);
  });

  it('keeps the discovery range and the ethnicity filters off unless switched on', () => {
    const c = loadConfig(base);
    expect(c.discoveryRange).toEqual({ enabled: false, minPopulation: 100, fairnessReview: null });
    expect(c.sensitive.enabled).toBe(false);
    expect(c.sensitive.dedicatedKey).toBe(false);
    expect(c.sensitive.indexKey).toHaveLength(32);
  });

  it('accepts a dedicated blind-index key as hex or base64, and rejects a short one', () => {
    const hex = 'ab'.repeat(32);
    expect(loadConfig({ ...base, SENSITIVE_INDEX_KEY: hex }).sensitive.indexKey.toString('hex')).toBe(hex);
    const b64 = Buffer.alloc(32, 9).toString('base64');
    expect(loadConfig({ ...base, SENSITIVE_INDEX_KEY: b64 }).sensitive).toMatchObject({ dedicatedKey: true });
    expect(() => loadConfig({ ...base, SENSITIVE_INDEX_KEY: 'too-short' })).toThrow(/SENSITIVE_INDEX_KEY/);
  });

  it('refuses the gated features in production until their sign-offs are recorded', () => {
    // Other development stand-ins still fail here; only the gate messages are checked.
    const prod = { ...base, NODE_ENV: 'production' };
    let problems: string[] = [];
    try {
      loadConfig({ ...prod, DISCOVERY_RANGE: 'true', SENSITIVE_FILTERS: 'true' });
    } catch (err) {
      problems = (err as ConfigError).problems;
    }
    const text = problems.join('\n');
    expect(text).toMatch(/DISCOVERY_RANGE_FAIRNESS_REVIEW/);
    expect(text).toMatch(/SENSITIVE_INDEX_KEY/);
    expect(text).toMatch(/SENSITIVE_FILTERS_SIGNOFF/);

    problems = [];
    try {
      loadConfig({
        ...prod,
        DISCOVERY_RANGE: 'true',
        DISCOVERY_RANGE_FAIRNESS_REVIEW: 'FR-2027-01',
        SENSITIVE_FILTERS: 'true',
        SENSITIVE_INDEX_KEY: 'cd'.repeat(32),
        SENSITIVE_FILTERS_SIGNOFF: 'Counsel memo 2027-02; DPIA v3',
      });
    } catch (err) {
      problems = (err as ConfigError).problems;
    }
    expect(problems.join('\n')).not.toMatch(/DISCOVERY_RANGE|SENSITIVE/);
  });

  it('lets a test copy try the gated features without sign-offs', () => {
    const c = loadConfig({ ...base, DISCOVERY_RANGE: 'true', SENSITIVE_FILTERS: 'true' });
    expect(c.discoveryRange.enabled).toBe(true);
    expect(c.sensitive.enabled).toBe(true);
  });

  it('requires SMTP settings when SMTP is chosen', () => {
    expect(() => loadConfig({ ...base, MAIL_TRANSPORT: 'smtp' })).toThrow(/SMTP_URL/);
  });

  describe('Premium payments', () => {
    const stripe = { STRIPE_SECRET_KEY: 'sk_test_abc123', STRIPE_WEBHOOK_SECRET: 'whsec_abc123', STRIPE_PRICES: 'price_a, price_b,price_a' };

    it('is off without Stripe, with more spins for Premium than without', () => {
      const c = loadConfig(base);
      expect(c.premium.stripe).toBeNull();
      expect(c.wheel).toMatchObject({ dailyFreeSpins: 5, premiumDailySpins: 15 });
      expect(() => loadConfig({ ...base, PREMIUM_WHEEL_DAILY_SPINS: '5' })).toThrow(/PREMIUM_WHEEL_DAILY_SPINS/);
    });

    it('needs the key, the webhook signing secret and the prices together', () => {
      expect(loadConfig({ ...base, ...stripe }).premium.stripe).toEqual({
        secretKey: 'sk_test_abc123',
        webhookSecret: 'whsec_abc123',
        prices: ['price_a', 'price_b'],
        portalConfiguration: null,
        apiBase: 'https://api.stripe.com',
        testMode: true,
      });
      expect(() => loadConfig({ ...base, ...stripe, STRIPE_WEBHOOK_SECRET: '' })).toThrow(/STRIPE_WEBHOOK_SECRET is required/);
      expect(() => loadConfig({ ...base, ...stripe, STRIPE_PRICES: '' })).toThrow(/STRIPE_PRICES is required/);
      expect(() => loadConfig({ ...base, ...stripe, STRIPE_SECRET_KEY: '' })).toThrow(/need STRIPE_SECRET_KEY/);
    });

    it('rejects values that aren’t Stripe’s', () => {
      expect(() => loadConfig({ ...base, ...stripe, STRIPE_SECRET_KEY: 'pk_test_abc' })).toThrow(/STRIPE_SECRET_KEY/);
      expect(() => loadConfig({ ...base, ...stripe, STRIPE_WEBHOOK_SECRET: 'abc' })).toThrow(/STRIPE_WEBHOOK_SECRET/);
      expect(() => loadConfig({ ...base, ...stripe, STRIPE_PRICES: 'prod_abc' })).toThrow(/STRIPE_PRICES/);
      expect(() => loadConfig({ ...base, ...stripe, STRIPE_PORTAL_CONFIGURATION: 'abc' })).toThrow(/STRIPE_PORTAL_CONFIGURATION/);
      expect(loadConfig({ ...base, ...stripe, STRIPE_PORTAL_CONFIGURATION: 'bpc_123' }).premium.stripe?.portalConfiguration).toBe('bpc_123');
      expect(() => loadConfig({ ...base, ...stripe, STRIPE_PRICES: 'price_a,price_b,price_c,price_d,price_e,price_f,price_g' })).toThrow(/up to 6/);
    });

    it('refuses a test key or a stand-in Stripe address in production', () => {
      let problems: string[] = [];
      try {
        loadConfig({ ...base, NODE_ENV: 'production', ...stripe, STRIPE_API_BASE: 'http://127.0.0.1:9999' });
      } catch (err) {
        problems = (err as ConfigError).problems;
      }
      expect(problems.join('\n')).toMatch(/test key/);
      expect(problems.join('\n')).toMatch(/STRIPE_API_BASE/);
    });
  });

  describe('age checks with Stripe Identity', () => {
    it('uses the development stand-in unless Stripe Identity is chosen', () => {
      const c = loadConfig(base);
      expect(c.ageAssuranceProvider).toBe('development');
      expect(c.ageIdentity).toBeNull();
    });

    it('needs a key that can read verification results', () => {
      expect(() => loadConfig({ ...base, AGE_ASSURANCE_PROVIDER: 'stripe_identity' })).toThrow(/STRIPE_IDENTITY_KEY is required/);
      expect(() => loadConfig({ ...base, AGE_ASSURANCE_PROVIDER: 'stripe_identity', STRIPE_IDENTITY_KEY: 'pk_test_abc' })).toThrow(
        /STRIPE_IDENTITY_KEY must be/,
      );
      const c = loadConfig({ ...base, AGE_ASSURANCE_PROVIDER: 'stripe_identity', STRIPE_IDENTITY_KEY: 'rk_test_abc123' });
      expect(c.ageIdentity).toEqual({ key: 'rk_test_abc123', apiBase: 'https://api.stripe.com', testMode: true });
    });

    it('counts as a real check in production, but not with a test key', () => {
      const problemsWith = (key: string) => {
        try {
          loadConfig({ ...base, NODE_ENV: 'production', AGE_ASSURANCE_PROVIDER: 'stripe_identity', STRIPE_IDENTITY_KEY: key });
          return [];
        } catch (err) {
          return (err as ConfigError).problems;
        }
      };
      expect(problemsWith('rk_live_abc123').join('\n')).not.toMatch(/AGE_ASSURANCE_PROVIDER|STRIPE_IDENTITY_KEY/);
      expect(problemsWith('rk_test_abc123').join('\n')).toMatch(/STRIPE_IDENTITY_KEY is a test key/);
    });
  });
});
