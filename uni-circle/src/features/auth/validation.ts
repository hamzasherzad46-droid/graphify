/** Pure helpers for sign-in, kept separate so they're easy to test. */

export function normaliseEmail(input: string): string {
  return input.trim().toLowerCase();
}

export function looksLikeEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** Keeps only digits, max 6. Lets people paste "123 456". */
export function cleanCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, 6);
}

export function isCompleteCode(code: string): boolean {
  return /^\d{6}$/.test(code);
}
