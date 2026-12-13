jest.mock('@/lib/supabase', () => ({ supabase: {} }));

import { cleanCode, isCompleteCode, looksLikeEmail, normaliseEmail } from '@/features/auth/validation';
import { birthYearError, isTreatedAsUnder18, moduleCodeError } from '@/features/onboarding/validation';
import { nextOnboardingStep, type ProfileWithProgress } from '@/features/profile/api';
import { filterModules } from '@/features/modules/api';

describe('sign-in helpers', () => {
  it('normalises emails', () => {
    expect(normaliseEmail('  Sam.Patel@UCL.ac.uk ')).toBe('sam.patel@ucl.ac.uk');
    expect(looksLikeEmail('sam@ucl.ac.uk')).toBe(true);
    expect(looksLikeEmail('sam@ucl')).toBe(false);
    expect(looksLikeEmail('sam ucl.ac.uk')).toBe(false);
  });

  it('accepts pasted codes with spaces and rejects short ones', () => {
    expect(cleanCode('123 456')).toBe('123456');
    expect(cleanCode('1234567')).toBe('123456');
    expect(isCompleteCode('123456')).toBe(true);
    expect(isCompleteCode('12345')).toBe(false);
  });
});

describe('birth year', () => {
  const now = 2026;
  it('accepts a normal student age', () => expect(birthYearError('2005', now)).toBeNull());
  it('rejects nonsense', () => expect(birthYearError('05', now)).not.toBeNull());
  it('rejects under 16s', () => expect(birthYearError('2012', now)).toMatch(/at least 16/));
  it('rejects impossible ages', () => expect(birthYearError('1900', now)).not.toBeNull());

  it('matches the database under-18 rule (safe side)', () => {
    expect(isTreatedAsUnder18(2010, now)).toBe(true);  // 16
    expect(isTreatedAsUnder18(2008, now)).toBe(true);  // 17 or 18: could still be 17
    expect(isTreatedAsUnder18(2007, now)).toBe(false); // 18 or 19: definitely an adult
  });
});

describe('onboarding order', () => {
  const base: ProfileWithProgress = {
    profile: {
      id: 'u', uni_id: null, display_name: null, course: null, year: null,
      birth_year: null, verified_at: '2026-01-01', is_admin: false,
    },
    enrolmentCount: 0,
  };
  const withProfile = (p: Partial<ProfileWithProgress['profile']>, enrolmentCount = 0) => ({
    profile: { ...base.profile, ...p },
    enrolmentCount,
  });

  it('asks for birth year first', () => expect(nextOnboardingStep(base)).toBe('birth-year'));
  it('then university', () => expect(nextOnboardingStep(withProfile({ birth_year: 2004 }))).toBe('university'));
  it('then course details', () =>
    expect(nextOnboardingStep(withProfile({ birth_year: 2004, uni_id: 'x' }))).toBe('course'));
  it('then modules', () =>
    expect(nextOnboardingStep(withProfile({ birth_year: 2004, uni_id: 'x', display_name: 'Sam', course: 'Bio', year: 1 }))).toBe('modules'));
  it('is done once at least one module is chosen', () =>
    expect(nextOnboardingStep(withProfile({ birth_year: 2004, uni_id: 'x', display_name: 'Sam', course: 'Bio', year: 1 }, 1))).toBe('done'));
});

describe('modules', () => {
  const modules = [
    { id: '1', code: 'BIO101', title: 'Cell Biology' },
    { id: '2', code: 'CHEM110', title: 'Organic Chemistry' },
  ];
  it('filters by code or title', () => {
    expect(filterModules(modules, 'bio').map((m) => m.id)).toEqual(['1']);
    expect(filterModules(modules, 'organic').map((m) => m.id)).toEqual(['2']);
    expect(filterModules(modules, '  ')).toHaveLength(2);
  });
  it('requires a module code', () => {
    expect(moduleCodeError(' ')).not.toBeNull();
    expect(moduleCodeError('BIO101')).toBeNull();
  });
});
