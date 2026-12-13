/** Pure rules for onboarding answers. Mirrors the database where it matters. */

export const MIN_AGE = 16;

/** Returns an error message, or null if the birth year is fine. */
export function birthYearError(input: string, currentYear: number): string | null {
  if (!/^\d{4}$/.test(input.trim())) return 'Enter the four-digit year, e.g. 2005.';
  const year = Number(input);
  if (year < currentYear - 100) return 'Please check the year.';
  if (year > currentYear - MIN_AGE) return `You need to be at least ${MIN_AGE} to use Uni Circle.`;
  return null;
}

/**
 * Same rule as private.is_under_18 in the database: anyone who might still be
 * 17 this calendar year counts as under 18.
 */
export function isTreatedAsUnder18(birthYear: number, currentYear: number): boolean {
  return currentYear - birthYear <= 18;
}

export const YEARS_OF_STUDY = [1, 2, 3, 4, 5, 6, 7] as const;

export function yearLabel(year: number): string {
  return year <= 4 ? `Year ${year}` : `Year ${year} (or postgraduate)`;
}

export function moduleCodeError(code: string): string | null {
  const c = code.trim();
  if (c.length === 0) return 'Enter the module code.';
  if (c.length > 30) return 'That code is too long.';
  return null;
}
