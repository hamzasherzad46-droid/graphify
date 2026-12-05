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
});
