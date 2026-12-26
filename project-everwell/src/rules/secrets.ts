import { tidy } from './text';

export type Secret = 'pin' | 'password' | 'bank' | 'code' | null;

const HARMLESS =
  /\b(?:rolling|safety|drawing|hair|bowling|hat|tie|clothes|cotter) ?pins?\b|\bpins and needles\b|\bpin ?(?:board|cushion|wheel)s?\b|\b(?:post|bar|dress|dialling|area) ?codes?\b/g;

/** The kinds of thing this app refuses to keep, because anyone who picks up the phone could see them. */
export const findSecret = (said: string): Secret => {
  const text = tidy(said).replace(HARMLESS, ' ');
  if (/\bpass ?(?:word|code|phrase)s?\b|\blog ?in details\b|\bsecret phrase\b/.test(text)) return 'password';
  if (/\bpin\b|\bpin ?numbers?\b|\bpins\b/.test(text)) return 'pin';
  if (
    /\bsort codes?\b|\b(?:account|card|credit card|debit card|iban|cvv|cvc) ?(?:numbers?|no)\b|\bcvv\b|\bcvc\b|\bsecurity (?:code|number)s?\b|\bnational insurance\b/.test(
      text,
    )
  )
    return 'bank';
  // Card numbers, and a sort code next to an account number.
  if (/(?:\d[ -]?){15,16}\b/.test(text)) return 'bank';
  if (/\b\d{2}[- ]\d{2}[- ]\d{2}\b.*\b\d{8}\b/.test(text)) return 'bank';
  if (/\bcode\b/.test(text) && /\d(?:[ -]?\d){2,}/.test(text)) return 'code';
  return null;
};

export const SECRET_NAMES: Record<Exclude<Secret, null>, string> = {
  pin: 'a PIN',
  password: 'a password',
  bank: 'bank details',
  code: 'a security code',
};

export const whyNot = (secret: Exclude<Secret, null>): string =>
  `That sounds like ${SECRET_NAMES[secret]}, so we won’t keep it. Anyone who picked up your phone could find it. Keep it somewhere private at home instead.`;
