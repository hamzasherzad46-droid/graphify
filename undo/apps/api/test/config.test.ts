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

  it('requires SMTP settings when SMTP is chosen', () => {
    expect(() => loadConfig({ ...base, MAIL_TRANSPORT: 'smtp' })).toThrow(/SMTP_URL/);
  });
});
