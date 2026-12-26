import { tidy } from './text';

export type Emergency = 'medical' | 'fall' | 'crisis' | null;

const NOT = "(?:can'?t|cannot|can not|couldn'?t|unable to|not able to|struggling to)";

const MEDICAL: RegExp[] = [
  /\bchest (?:is |feels? )?(?:really |very |so )?(?:pains?|hurts?|hurting|tight|tightness|aches?|aching|crushing|heavy)\b/,
  /\b(?:pains?|tightness|pressure|ache|crushing) (?:in|across|on|round|around) (?:my |his |her |the |their )?(?:left |right )?chest\b/,
  /\bheart attack\b/,
  /\b(?:having|had|have|has|is it|been) (?:a |an )?stroke\b/,
  /\bface (?:is |has |'s )?(?:drooping|drooped|dropped|fallen on one side)\b/,
  /\b(?:slurring|slurred) (?:my |his |her |their )?(?:speech|words)\b|\bspeech is slurred\b/,
  new RegExp(`\\b${NOT} (?:breathe|get my breath|catch my breath)\\b`),
  /\b(?:trouble|difficulty|hard time) breathing\b|\bstruggling (?:to breathe|for breath)\b/,
  /\b(?:bleeding (?:badly|heavily|a lot)|won'?t stop bleeding|losing a lot of blood)\b/,
  /\b(?:unconscious|passed out|collapsed|not breathing|isn'?t breathing|choking)\b/,
  /\b(?:call|ring|dial|need|get) (?:me )?(?:an |the )?(?:999|ambulance)\b/,
  /\b(?:taken|took|swallowed) (?:too many|a lot of|all (?:of )?my) (?:pills|tablets|medicines?|painkillers)\b/,
];

const FALL: RegExp[] = [
  new RegExp(`\\b(?:fallen|fell|fall|on the floor|on the ground)\\b.*\\b${NOT} (?:get|stand) (?:back )?up\\b`),
  new RegExp(`\\b${NOT} (?:get|stand) (?:back )?up\\b.*\\b(?:fallen|fell|fall|floor|ground)\\b`),
  /\b(?:stuck|lying) on the (?:floor|ground)\b/,
];

const CRISIS: RegExp[] = [
  /\b(?:kill|hurt|harm) myself\b/,
  /\bsuicid(?:e|al)\b/,
  /\b(?:want|wanted|going|ready) to die\b/,
  /\b(?:end|ending) (?:my life|it all)\b/,
  /\b(?:don'?t|do not) want to (?:be here|live|wake up|go on)(?: any ?more)?\b/,
  /\bno (?:point|reason) (?:in )?(?:living|going on)\b/,
];

/**
 * Checked before anything else and before any AI. It would rather show 999 when it wasn't
 * needed than miss it, so words like "no chest pain" still match.
 */
export const findEmergency = (said: string): Emergency => {
  const text = tidy(said);
  if (CRISIS.some((pattern) => pattern.test(text))) return 'crisis';
  if (FALL.some((pattern) => pattern.test(text))) return 'fall';
  if (MEDICAL.some((pattern) => pattern.test(text))) return 'medical';
  return null;
};
