import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  AdminUserDetailDto,
  AdminUserSummaryDto,
  ApiErrorBody,
  AuditPageDto,
  ModerationOverviewDto,
  SessionDto,
  StaffMemberDto,
  StaffRecoveryCodesDto,
  StaffTwoStepDto,
  StaffTwoStepSetupDto,
} from '@undo/shared';
import { base32Decode, base32Encode, hotp, matchTotp, totpStep } from '../src/auth/totp';
import { productionProblems } from '../src/config';
import { auth, createPerson, createTestContext, json, testConfig, type Person, type TestContext } from './helpers';

describe('authenticator codes (RFC 6238)', () => {
  // The RFC's SHA-1 test secret and expected 8-digit values.
  const secret = Buffer.from('12345678901234567890');
  it('matches the RFC test vectors', () => {
    expect(hotp(secret, Math.floor(59 / 30), 8)).toBe('94287082');
    expect(hotp(secret, Math.floor(1111111109 / 30), 8)).toBe('07081804');
    expect(hotp(secret, Math.floor(1234567890 / 30), 8)).toBe('89005924');
    expect(hotp(secret, Math.floor(2000000000 / 30), 8)).toBe('69279037');
  });

  it('round-trips base32 and accepts one step of drift, once', () => {
    expect(base32Encode(secret)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(base32Decode('gezd gnbv gy3t qojq gezd gnbv gy3t qojq')).toEqual(secret);
    const now = 1_800_000_000_000;
    const step = totpStep(now);
    expect(matchTotp(secret, hotp(secret, step), now, 0)).toBe(step);
    expect(matchTotp(secret, hotp(secret, step - 1), now, 0)).toBe(step - 1);
    expect(matchTotp(secret, hotp(secret, step + 1), now, 0)).toBe(step + 1);
    expect(matchTotp(secret, hotp(secret, step + 2), now, 0)).toBeNull();
    // Already used.
    expect(matchTotp(secret, hotp(secret, step), now, step)).toBeNull();
    expect(matchTotp(secret, 'abcdef', now, 0)).toBeNull();
  });

  it('cannot be switched off in production', () => {
    expect(productionProblems(testConfig({ env: 'production', staffTwoStep: false })).join('\n')).toMatch(/STAFF_TWO_STEP/);
    expect(productionProblems(testConfig({ env: 'production', staffTwoStep: true })).join('\n')).not.toMatch(/STAFF_TWO_STEP/);
  });
});

let t: TestContext;
let n = 0;
beforeAll(async () => {
  t = await createTestContext({ staffTwoStep: true });
});
afterAll(async () => {
  await t.close();
});

const where = () => {
  n += 1;
  return { city: `Consoleton ${n}`, location: { lat: 20 + n, lng: -100 } };
};

const get = (p: { token: string }, url: string) => t.app.inject({ method: 'GET', url, headers: auth(p.token) });
const post = (p: { token: string }, url: string, payload: object = {}) =>
  t.app.inject({ method: 'POST', url, headers: auth(p.token), payload });

const code = (secret: string, offset = 0) => hotp(base32Decode(secret), totpStep() + offset);

async function newSession(p: Person): Promise<{ token: string }> {
  const res = await t.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: p.email, password: p.password } });
  return { token: json<SessionDto>(res).token };
}

/** A staff member who has set up two-step sign-in on their current session. */
async function staffMember(role: 'moderator' | 'admin', name = 'Staff') {
  const p = await createPerson(t, { ...where(), name });
  await t.pool.query(`insert into staff_members (user_id, role) values ($1, $2)`, [p.userId, role]);
  const setup = json<StaffTwoStepSetupDto>(await post(p, '/v1/staff/two-step/setup', { password: p.password }));
  const confirmCode = code(setup.secret);
  const codes = json<StaffRecoveryCodesDto>(await post(p, '/v1/staff/two-step/confirm', { code: confirmCode }));
  return { ...p, secret: setup.secret, confirmCode, recoveryCodes: codes.recoveryCodes };
}

describe('staff two-step sign-in', () => {
  it('is required before any staff tool works, and set up with the password and a code', async () => {
    const mod = await createPerson(t, { ...where(), name: 'Mo' });
    const member = await createPerson(t, where());
    expect(json<ApiErrorBody>(await get(member, '/v1/staff/two-step')).error.code).toBe('staff_only');
    expect(json<ApiErrorBody>(await get(member, '/v1/admin/reports')).error.code).toBe('staff_only');

    await t.pool.query(`insert into staff_members (user_id, role) values ($1, 'moderator')`, [mod.userId]);
    const blocked = await get(mod, '/v1/admin/reports');
    expect(blocked.statusCode).toBe(403);
    expect(json<ApiErrorBody>(blocked).error.code).toBe('staff_two_step_setup');
    expect(json<StaffTwoStepDto>(await get(mod, '/v1/staff/two-step'))).toMatchObject({ required: true, setUp: false, verified: false });

    expect((await post(mod, '/v1/staff/two-step/setup', { password: 'not-my-password' })).statusCode).toBe(401);
    const setup = json<StaffTwoStepSetupDto>(await post(mod, '/v1/staff/two-step/setup', { password: mod.password }));
    expect(setup.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(setup.otpauthUrl).toMatch(/^otpauth:\/\/totp\/UNDO%20Staff%3A.+\?secret=[A-Z2-7]{32}&issuer=UNDO\+Staff/);
    // The secret is stored encrypted, never as typed.
    const stored = await t.pool.query<{ secret: Buffer }>(`select secret from staff_two_step where user_id = $1`, [mod.userId]);
    expect(stored.rows[0]!.secret.toString('latin1')).not.toContain(setup.secret);
    expect(base32Encode(stored.rows[0]!.secret)).not.toBe(setup.secret);

    const wrong = await post(mod, '/v1/staff/two-step/confirm', { code: code(setup.secret) === '000000' ? '111111' : '000000' });
    expect(wrong.statusCode).toBe(400);
    const done = json<StaffRecoveryCodesDto>(await post(mod, '/v1/staff/two-step/confirm', { code: code(setup.secret) }));
    expect(done.recoveryCodes).toHaveLength(10);
    expect(new Set(done.recoveryCodes).size).toBe(10);
    expect(done.recoveryCodes[0]).toMatch(/^[a-z0-9]{5}-[a-z0-9]{5}$/);

    expect((await get(mod, '/v1/admin/reports')).statusCode).toBe(200);
    expect(json<StaffTwoStepDto>(await get(mod, '/v1/staff/two-step'))).toMatchObject({ setUp: true, verified: true, recoveryCodesLeft: 10 });
    // Setting it up again needs an admin reset.
    expect((await post(mod, '/v1/staff/two-step/setup', { password: mod.password })).statusCode).toBe(409);
  });

  it('is asked for again on every new session, and each code works once', async () => {
    const mod = await staffMember('moderator');
    const other = await newSession(mod);
    expect(json<ApiErrorBody>(await get(other, '/v1/admin/reports')).error.code).toBe('staff_two_step_required');
    // The code used to confirm set-up cannot be replayed.
    expect((await post(other, '/v1/staff/two-step/verify', { code: mod.confirmCode })).statusCode).toBe(400);
    const next = code(mod.secret, 1);
    expect(json<StaffTwoStepDto>(await post(other, '/v1/staff/two-step/verify', { code: next })).verified).toBe(true);
    expect((await get(other, '/v1/admin/reports')).statusCode).toBe(200);

    const third = await newSession(mod);
    expect((await post(third, '/v1/staff/two-step/verify', { code: next })).statusCode).toBe(400);
    // A recovery code works once, typed with any spacing or case.
    const rc = mod.recoveryCodes[0]!.toUpperCase().replace('-', ' ');
    expect((await post(third, '/v1/staff/two-step/verify', { recoveryCode: rc })).statusCode).toBe(200);
    const fourth = await newSession(mod);
    expect((await post(fourth, '/v1/staff/two-step/verify', { recoveryCode: rc })).statusCode).toBe(400);
    expect(json<StaffTwoStepDto>(await get(fourth, '/v1/staff/two-step')).recoveryCodesLeft).toBe(9);

    // Every attempt is in the audit log.
    const { rows } = await t.pool.query<{ action: string }>(
      `select action from audit_log where actor_id = $1 and action like 'staff.two_step%' order by id`,
      [mod.userId],
    );
    expect(rows.map((r) => r.action)).toEqual([
      'staff.two_step.setup_started',
      'staff.two_step.set_up',
      'staff.two_step.failed',
      'staff.two_step.verified',
      'staff.two_step.failed',
      'staff.two_step.verified',
      'staff.two_step.failed',
    ]);
  });
});

describe('moderation console', () => {
  let admin: Awaited<ReturnType<typeof staffMember>>;
  let mod: Awaited<ReturnType<typeof staffMember>>;
  beforeAll(async () => {
    admin = await staffMember('admin', 'Ada');
    mod = await staffMember('moderator', 'Moe');
  });

  it('shows how much is waiting in each queue', async () => {
    const o = json<ModerationOverviewDto>(await get(mod, '/v1/admin/overview'));
    expect(o.role).toBe('moderator');
    expect(o.reports).toMatchObject({ waiting: expect.any(Number), byPriority: expect.any(Object) });
    expect(o.profilePhotos.waiting).toBeGreaterThanOrEqual(0);
    expect(o.chatPhotos).toEqual({ waiting: 0, oldestAt: null });
  });

  it('finds accounts by email, name or ID, and records each look-up', async () => {
    const p = await createPerson(t, { ...where(), name: 'Zebedee' });
    const byEmail = json<AdminUserSummaryDto[]>(await get(mod, `/v1/admin/users?q=${encodeURIComponent(p.email.slice(0, 12))}`));
    expect(byEmail.map((u) => u.userId)).toContain(p.userId);
    const byName = json<AdminUserSummaryDto[]>(await get(mod, '/v1/admin/users?q=ebede'));
    expect(byName.map((u) => u.userId)).toEqual([p.userId]);
    const byId = json<AdminUserSummaryDto[]>(await get(mod, `/v1/admin/users?q=${p.userId}`));
    expect(byId[0]).toMatchObject({ userId: p.userId, displayName: 'Zebedee', status: 'active', staffRole: null });
    // Wildcards are matched literally.
    expect(json<AdminUserSummaryDto[]>(await get(mod, '/v1/admin/users?q=%25%25'))).toEqual([]);
    expect(json<AdminUserSummaryDto[]>(await get(mod, '/v1/admin/users?q=__'))).toEqual([]);
    expect((await get(mod, '/v1/admin/users?q=a')).statusCode).toBe(400);

    const detail = json<AdminUserDetailDto>(await get(mod, `/v1/admin/users/${p.userId}`));
    expect(detail).toMatchObject({ email: p.email, emailVerified: true, ageVerified: true, matchCount: 0, reportsMade: 0 });
    expect(detail.profile?.photos).toHaveLength(1);
    const { rows } = await t.pool.query(`select 1 from audit_log where actor_id = $1 and action = 'user.viewed' and target_id = $2`, [
      mod.userId,
      p.userId,
    ]);
    expect(rows).toHaveLength(1);
  });

  it('warns, suspends and bans directly, never staff or yourself', async () => {
    const p = await createPerson(t, where());
    const act = (body: object, who = mod, id = p.userId) => post(who, `/v1/admin/users/${id}/action`, body);

    expect((await act({ action: 'warn', reason: 'Please keep it friendly' })).statusCode).toBe(200);
    expect(t.mailer.lastTo(p.email)?.subject).toMatch(/warning/i);
    expect((await act({ action: 'suspend', reason: 'Repeated rudeness' })).statusCode).toBe(400);
    expect(json<{ status: string }>(await act({ action: 'suspend', reason: 'Repeated rudeness', suspendDays: 3 })).status).toBe('suspended');
    expect(json<{ status: string }>(await act({ action: 'ban', reason: 'Threats' })).status).toBe('banned');
    expect((await get(p, '/v1/me')).statusCode).toBe(401);
    expect((await act({ action: 'ban', reason: 'Again' })).statusCode).toBe(409);

    const detail = json<AdminUserDetailDto>(await get(mod, `/v1/admin/users/${p.userId}`));
    expect(detail.status).toBe('banned');
    expect(detail.actions.map((a) => [a.action, a.staffName])).toEqual([
      ['ban', 'Moe'],
      ['suspend', 'Moe'],
      ['warn', 'Moe'],
    ]);

    expect(json<ApiErrorBody>(await act({ action: 'warn', reason: 'Testing' }, mod, admin.userId)).error.code).toBe('staff_target');
    expect(json<ApiErrorBody>(await act({ action: 'warn', reason: 'Testing' }, mod, mod.userId)).error.code).toBe('conflict_of_interest');
  });

  it('keeps the audit log and staff management for admins', async () => {
    expect(json<ApiErrorBody>(await get(mod, '/v1/admin/audit')).error.code).toBe('admin_only');
    expect(json<ApiErrorBody>(await get(mod, '/v1/admin/staff')).error.code).toBe('admin_only');

    const first = json<AuditPageDto>(await get(admin, '/v1/admin/audit?limit=3'));
    expect(first.entries).toHaveLength(3);
    expect(first.nextBefore).toBe(first.entries[2]!.id);
    const older = json<AuditPageDto>(await get(admin, `/v1/admin/audit?limit=3&before=${first.nextBefore}`));
    expect(BigInt(older.entries[0]!.id)).toBeLessThan(BigInt(first.entries[2]!.id));
    const mine = json<AuditPageDto>(await get(admin, `/v1/admin/audit?q=${mod.userId}&limit=200`));
    expect(mine.entries.length).toBeGreaterThan(0);
    expect(mine.entries.every((e) => e.actorId === mod.userId || e.targetId === mod.userId)).toBe(true);
    const bans = json<AuditPageDto>(await get(admin, '/v1/admin/audit?q=user.ban'));
    expect(bans.entries.every((e) => e.action.startsWith('user.ban'))).toBe(true);
    expect(bans.entries[0]?.actorEmail).toBe(mod.email);
  });

  it('lets admins grant, change and remove staff access', async () => {
    const newbie = await createPerson(t, { ...where(), name: 'Nia' });
    expect((await post(admin, '/v1/admin/staff', { email: 'nobody@example.com', role: 'moderator' })).statusCode).toBe(404);
    expect((await post(admin, '/v1/admin/staff', { email: newbie.email.toUpperCase(), role: 'moderator' })).statusCode).toBe(201);
    expect((await post(admin, '/v1/admin/staff', { email: newbie.email, role: 'moderator' })).statusCode).toBe(409);
    let staff = json<StaffMemberDto[]>(await get(admin, '/v1/admin/staff'));
    expect(staff.find((s) => s.userId === newbie.userId)).toMatchObject({ role: 'moderator', twoStepSetUp: false, displayName: 'Nia' });
    // New staff still have to set up two-step sign-in.
    expect(json<ApiErrorBody>(await get(newbie, '/v1/admin/reports')).error.code).toBe('staff_two_step_setup');

    const put = (id: string, role: string) => t.app.inject({ method: 'PUT', url: `/v1/admin/staff/${id}`, headers: auth(admin.token), payload: { role } });
    expect((await put(newbie.userId, 'admin')).statusCode).toBe(200);
    expect(json<ApiErrorBody>(await put(admin.userId, 'moderator')).error.code).toBe('own_access');

    // Resetting someone's two-step sign-in sends them back to set-up.
    expect((await post(admin, `/v1/admin/staff/${mod.userId}/reset-two-step`)).statusCode).toBe(200);
    expect(json<ApiErrorBody>(await get(mod, '/v1/admin/reports')).error.code).toBe('staff_two_step_setup');
    expect(json<ApiErrorBody>(await post(admin, `/v1/admin/staff/${admin.userId}/reset-two-step`)).error.code).toBe('own_access');

    const del = (id: string) => t.app.inject({ method: 'DELETE', url: `/v1/admin/staff/${id}`, headers: auth(admin.token) });
    expect((await del(newbie.userId)).statusCode).toBe(204);
    expect(json<ApiErrorBody>(await get(newbie, '/v1/admin/reports')).error.code).toBe('staff_only');
    expect((await del(admin.userId)).statusCode).toBe(403);
    staff = json<StaffMemberDto[]>(await get(admin, '/v1/admin/staff'));
    expect(staff.map((s) => s.userId)).not.toContain(newbie.userId);
    const { rows } = await t.pool.query<{ action: string }>(
      `select action from audit_log where actor_id = $1 and action like 'staff.%' order by id`,
      [admin.userId],
    );
    expect(rows.map((r) => r.action)).toEqual(
      expect.arrayContaining(['staff.granted', 'staff.role_changed', 'staff.two_step_reset', 'staff.removed']),
    );
  });
});
