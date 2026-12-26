import type { AiFailure } from '../../supabase/functions/_shared/contract';

export class AiError extends Error {
  constructor(readonly why: AiFailure) {
    super(why);
  }
}

/** What we say when the AI can't answer. Always says what still works. */
export const FAILURES: Record<AiFailure, string> = {
  offline: 'We can’t answer that without the internet. Your plan, your reminders and the scam check still work.',
  limit: 'You’ve asked all your questions for today. You can ask more tomorrow. Everything else still works.',
  month: 'You’ve asked all your questions for this month. You can ask more from the 1st. Everything else still works.',
  busy: 'We can’t answer just now. Please try again in a few minutes.',
  off: 'Questions like that aren’t switched on in this version. Everything else still works.',
  failed: 'Sorry, we couldn’t answer that. Try asking in a different way.',
};
