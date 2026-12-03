/** Minimum age for any UNDO account. */
export const MINIMUM_AGE = 18;
export const MAXIMUM_AGE = 99;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parses YYYY-MM-DD into UTC parts, rejecting impossible dates such as 2001-02-30. */
export function parseIsoDate(value: string): { year: number; month: number; day: number } | null {
  const m = ISO_DATE.exec(value);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return { year, month, day };
}

/**
 * Age in whole years on a given date (default: today, UTC). Someone born on 29 February
 * turns a year older on 1 March in non-leap years, which is the UK legal convention.
 */
export function ageOn(dateOfBirth: string, on: Date = new Date()): number {
  const dob = parseIsoDate(dateOfBirth);
  if (!dob) throw new Error(`Invalid date of birth: ${dateOfBirth}`);
  const y = on.getUTCFullYear();
  const m = on.getUTCMonth() + 1;
  const d = on.getUTCDate();
  let age = y - dob.year;
  if (m < dob.month || (m === dob.month && d < dob.day)) age -= 1;
  return age;
}

export function isAdult(dateOfBirth: string, on: Date = new Date()): boolean {
  return ageOn(dateOfBirth, on) >= MINIMUM_AGE;
}
