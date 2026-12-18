/**
 * UniCircle plans. What each plan includes is decided here, on the server, and nowhere else: the app
 * only shows what the server says. Allowances reset on the 1st of each month (UTC). Nothing is
 * unlimited.
 */

/** Monthly allowances, by kind of AI work. */
export const KINDS = {
  transcribeMinutes: 'Lecture transcription (minutes)',
  summaries: 'Lecture summaries',
  quizzes: 'Quiz and mock exam generations',
  assistant: 'AI assistant requests',
  flashcardSets: 'Flashcard sets',
};

export const PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    limits: { transcribeMinutes: 30, summaries: 5, quizzes: 5, assistant: 20, flashcardSets: 5 },
    // Plus-only tools: advanced revision planning, exportable revision packs, advanced analytics.
    features: { revisionPlan: false, revisionPack: false, analytics: false },
  },
  plus: {
    id: 'plus',
    name: 'UniCircle Plus',
    limits: { transcribeMinutes: 300, summaries: 30, quizzes: 50, assistant: 150, flashcardSets: 100 },
    features: { revisionPlan: true, revisionPack: true, analytics: true },
  },
};

/** The paid prices. Stripe holds the real price objects; these are what the app shows. */
export const PRICES = {
  plus_monthly: { plan: 'plus', amount: 499, currency: 'gbp', interval: 'month', label: '£4.99 a month' },
  plus_annual: { plan: 'plus', amount: 3999, currency: 'gbp', interval: 'year', label: '£39.99 a year' },
};

/** "2026-12" for the month a date falls in (UTC). */
export const monthKey = (d = new Date()) => d.toISOString().slice(0, 7);

/** When this month's allowances start again: the 1st of next month, 00:00 UTC. */
export function resetsAt(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString();
}
