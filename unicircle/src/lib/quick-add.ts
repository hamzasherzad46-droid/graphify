/**
 * The one box on Today: works out what a typed line means. "£6 lunch" is spending, "essay due fri
 * 5pm 2000 words" is coursework, "can I afford £40" is a question, and anything else is a reminder.
 * All on the phone: no AI, and nothing is sent anywhere.
 *
 * Pure, with type-only imports, so the tests can run it directly.
 */
import type { AssignmentKind, Module, ReminderRepeat } from '@/data/types';
import { hhmm, plusDays } from './classes.ts';

export type QuickKind = 'spend' | 'afford' | 'balance' | 'coursework' | 'exam' | 'reminder';

export interface Quick {
  kind: QuickKind;
  /** Other things it could be, to switch to with one tap. */
  also: QuickKind[];
  title: string;
  /** Days from today, or null when no day was given. Only spending can be in the past. */
  day: number | null;
  /** "17:00", when a time was given. */
  time?: string;
  repeat?: ReminderRepeat;
  amount?: number;
  food?: boolean;
  words?: number;
  coursework: AssignmentKind;
  moduleId?: string;
}

const DAY = 86_400_000;
/** Hold the place of the amount and the word count (characters nobody types). */
const AMOUNT = '\uE000';
const WORDS = '\uE001';
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const WD = '(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)';
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };

const KINDS: [RegExp, AssignmentKind][] = [
  [/\blab reports?\b/i, 'Lab report'],
  [/\bproblem (?:set|sheet)s?\b|\bworksheets?\b|\bexercise sheets?\b/i, 'Problem set'],
  [/\bessays?\b/i, 'Essay'],
  [/\breports?\b/i, 'Report'],
  [/\bpresentations?\b/i, 'Presentation'],
  [/\bdissertations?\b|\bthesis\b/i, 'Dissertation'],
  [/\bportfolios?\b/i, 'Portfolio'],
  [/\bprojects?\b/i, 'Project'],
  [/\bcourse ?work\b|\bassignments?\b/i, 'Essay'],
];
const EXAM = /\b(?:exams?|mid ?terms?|finals?|class test|in-class test|viva)\b/i;
const TEST = /\b(?:tests?|quiz)\b/i;
/** Starts with something to do: a reminder about the work, not the work itself. */
const DOING = /^(?:remind|remember|don'?t forget|print|finish|start|write|read|email|e-mail|ask|call|ring|text|buy|get|send|check|bring|book|pay|revise|study|do|go|meet|pick|return|reply|sign|apply|submit|hand|upload|look|make|plan|practi[cs]e|watch|chase|proof ?read|edit|cancel|collect|take)\b/i;
const GROCERIES = /\b(?:tesco|aldi|lidl|asda|sainsbury'?s?|morrisons?|co-?op|waitrose|iceland|ocado|food ?shop(?:ping)?|groceries|grocery|big shop|weekly shop)\b/i;

const clampDay = (y: number, m: number, d: number) => {
  const x = new Date(y, m, d);
  return x.getMonth() === m ? x : null;
};

/** `as` reads the line as that kind of thing, when the student says what it is. */
export function parseQuick(input: string, now: Date, modules: Pick<Module, 'id' | 'code' | 'name'>[] = [], as?: QuickKind): Quick | null {
  let rest = ` ${input.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim()} `;
  const raw = rest.trim();
  if (!raw) return null;
  const today = plusDays(now, 0);
  const wd = (now.getDay() + 6) % 7;
  /** Finds something, takes it out of the text, and hands back what matched. A number that may be wanted in the title leaves its place marked. */
  const kept: Record<string, string> = {};
  const take = (re: RegExp, mark = ''): RegExpExecArray | null => {
    const m = re.exec(rest);
    if (m) rest = `${rest.slice(0, m.index)} ${mark} ${rest.slice(m.index + m[0].length)}`;
    if (m && mark) kept[mark] = m[0].trim();
    return m;
  };
  const between = (d: Date) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / DAY);

  // ---- Money
  const afford = /\bafford\b|^(?:can|could|should) i (?:buy|spend|get)\b/i.test(raw);
  const balance = /^(?:my |bank |new |current )*bal(?:ance)?\b/i.test(raw) || /\b(?:in|left in) (?:my|the) (?:bank|account)\b/i.test(raw);
  const spent = /\b(?:spent|paid|bought|cost)\b/i.test(raw);
  let amount: number | undefined;
  const pound = take(/£ ?(\d[\d,]*(?:\.\d{1,2})?)(?!\d)/, AMOUNT) ?? take(/(?<![\d.:/])(\d[\d,]*(?:\.\d{1,2})?) ?(?:quid|pounds?|gbp)\b/i, AMOUNT);
  if (pound) amount = Number(pound[1].replace(/,/g, ''));
  else {
    const p = take(/(?<![\d.:/])(\d{1,3}) ?p\b(?!\.?m)/i, AMOUNT);
    if (p) amount = Number(p[1]) / 100;
    else if (afford || balance || spent) {
      const n = take(/(?<![\d:/])(\d[\d,]*(?:\.\d{1,2})?)(?![\d:/]| ?(?:am|pm)\b|st\b|nd\b|rd\b|th\b)/i, AMOUNT);
      if (n) amount = Number(n[1].replace(/,/g, ''));
    }
  }
  if (amount !== undefined && !(amount > 0 || balance)) amount = undefined;

  // ---- Words
  const w = take(/(\d[\d,.]*) ?(k)?[ -]?words?\b/i, WORDS) ?? take(/\b(\d+(?:\.\d)?)(k)\b/i, WORDS);
  const words = w ? Math.round(Number(w[1].replace(/,/g, '')) * (w[2] ? 1000 : 1)) || undefined : undefined;

  // ---- Repeats
  let repeat: ReminderRepeat | undefined;
  let day: number | null = null;
  const wdOf = (t: string) => WEEKDAYS.findIndex((x) => x.startsWith(t.toLowerCase().slice(0, 3)));
  const each = take(new RegExp(`\\b(?:every|each) ${WD}s?\\b`, 'i')) ?? take(new RegExp(`\\b(?:on )?(${WEEKDAYS.map((x) => `${x}s`).join('|')})\\b`, 'i'));
  if (each) {
    repeat = 'weekly';
    day = (wdOf(each[1]) - wd + 7) % 7;
  } else if (take(/\b(?:every ?day|daily|every (?:morning|night|evening))\b/i)) {
    repeat = 'daily';
    day = 0;
  } else if (take(/\b(?:every week|weekly)\b/i)) repeat = 'weekly';

  // ---- Days
  let past: number | null = null;
  let night = false;
  if (day === null) {
    let m: RegExpExecArray | null;
    if (take(/\b(?:the )?day after tomorrow\b/i)) day = 2;
    else if (take(/\b(?:tomorrow|tmrw|tmr|tomoz|2moro)\b/i)) day = 1;
    else if (take(/\btonight\b/i)) {
      day = 0;
      night = true;
    } else if (take(/\b(?:today|this (?:morning|afternoon|evening))\b/i)) day = 0;
    else if (take(/\b(?:yesterday|last night)\b/i)) past = -1;
    else if ((m = take(/\bin (\d{1,2}|a|an|one|two|three|four|five|six|seven) (day|week)s?\b/i))) day = (NUMBERS[m[1].toLowerCase()] ?? Number(m[1])) * (m[2].toLowerCase() === 'week' ? 7 : 1);
    else if ((m = take(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MON}\\b(?: (20\\d\\d))?`, 'i')) ?? null)) day = dated(Number(m[1]), m[2], m[3]);
    else if ((m = take(new RegExp(`\\b${MON} (\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?:,? (20\\d\\d))?`, 'i')) ?? null)) day = dated(Number(m[2]), m[1], m[3]);
    else if ((m = take(/(?<![\d£.])(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?(?![\d/])/))) {
      const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : undefined;
      day = byParts(Number(m[1]), Number(m[2]) - 1, y);
    } else if ((m = take(new RegExp(`\\bnext ${WD}\\b`, 'i')))) day = 7 - wd + wdOf(m[1]);
    // Short names only where they can't be a word in the sentence ("sun cream", "sat with Mia").
    else if ((m = take(new RegExp(`\\b(${WEEKDAYS.join('|')})\\b`, 'i')) ?? take(new RegExp(`(?<=\\b(?:on|by|due|this|for|until|before) )${WD}\\b`, 'i')) ?? take(new RegExp(`\\b${WD}(?= *$| (?:at )?\\d)`, 'i')))) day = (wdOf(m[1]) - wd + 7) % 7;
    else if ((m = take(/\b(?:the )?(\d{1,2})(?:st|nd|rd|th)\b(?![ -]hand)/i))) {
      const d = Number(m[1]);
      for (let k = 0; k < 3 && day === null; k++) {
        const x = clampDay(now.getFullYear(), now.getMonth() + k, d);
        if (x && x >= today && x.getDate() === d) day = between(x);
      }
    } else if (take(/\bnext week\b/i)) day = 7;
  }
  function byParts(d: number, m: number, y?: number): number | null {
    const x = clampDay(y ?? now.getFullYear(), m, d);
    if (!x || m < 0 || m > 11) return null;
    if (x < today && y === undefined) return between(new Date(now.getFullYear() + 1, m, d));
    return x < today ? null : between(x);
  }
  function dated(d: number, mon: string, y?: string) {
    return byParts(d, MONTHS.findIndex((x) => x.startsWith(mon.toLowerCase().slice(0, 3))), y ? Number(y) : undefined);
  }

  // ---- Times
  let mins: number | null = null;
  let t: RegExpExecArray | null;
  if ((t = take(/\b(?:at )?(\d{1,2})(?:[:.](\d{2}))? ?(am|pm|a\.m\.|p\.m\.)(?![a-z])/i))) {
    const h = Number(t[1]);
    if (h >= 1 && h <= 12 && Number(t[2] || 0) < 60) mins = ((h % 12) + (/^p/i.test(t[3]) ? 12 : 0)) * 60 + Number(t[2] || 0);
  } else if ((t = take(/\b(?:at )?([01]?\d|2[0-3]):([0-5]\d)\b/))) mins = Number(t[1]) * 60 + Number(t[2]);
  else if (take(/\b(?:at )?(?:noon|midday)\b/i)) mins = 720;
  else if (take(/\b(?:at )?midnight\b/i)) mins = 1439;
  else if ((t = take(/\bat (\d{1,2})(?:\.([0-5]\d))?(?=[ ,.]|$)/i)) && Number(t[1]) <= 23) {
    // "At 5" is teatime; "at 9" is in the morning.
    const h = Number(t[1]);
    mins = (h >= 1 && h <= 7 ? h + 12 : h) * 60 + Number(t[2] || 0);
  } else if (day !== null && (t = take(/\b(?:in the )?(morning|afternoon|evening)\b/i))) mins = { morning: 540, afternoon: 840, evening: 1080 }[t[1].toLowerCase()]!;
  else if (night) mins = 1200;
  // A time with no day means today, or tomorrow if it's already gone.
  if (mins !== null && day === null && past === null) day = mins > now.getHours() * 60 + now.getMinutes() ? 0 : 1;

  // ---- What it is
  const module = findModule(raw, modules);
  const kindOf = KINDS.find(([re]) => re.test(raw))?.[1];
  const due = /\b(?:due|deadline|hand(?:ed)? in|submission)\b/i.test(raw);
  const doing = DOING.test(raw);
  const exam = EXAM.test(raw) || (TEST.test(raw) && !!module);
  let kind: QuickKind = 'reminder';
  if (amount !== undefined && afford) kind = 'afford';
  else if (amount !== undefined && balance) kind = 'balance';
  // Money still to be paid ("give Sam £10 on Friday") is something to remember, not something spent.
  else if (amount !== undefined && (spent || past !== null || ((day === null || (day === 0 && mins === null)) && !repeat && !/^(?:pay|give|send|remind|owe|transfer|get|ask|return)\b/i.test(raw)))) kind = 'spend';
  else if (exam && !doing && !repeat && !due) kind = 'exam';
  else if (kindOf && !repeat && (due || words) && !/^remind/i.test(raw)) kind = 'coursework';
  else if (kindOf && !repeat && !doing && day !== null) kind = 'coursework';
  else if (due && module && !doing) kind = 'coursework';

  if (as && (amount !== undefined || !['spend', 'afford', 'balance'].includes(as))) kind = as;
  // "Give Sam £10" keeps its £10; "£6 lunch" is just "Lunch".
  const text = kind === 'reminder' ? rest.replace(AMOUNT, () => kept[AMOUNT] ?? '').replace(WORDS, () => kept[WORDS] ?? '') : rest.replace(AMOUNT, '').replace(WORDS, '');
  const title = tidy(text, kind);
  const dated2 = day !== null;
  const also: QuickKind[] = (
    amount !== undefined ? (['spend', 'afford', 'reminder'] as QuickKind[]) : dated2 || kindOf || exam || due ? (['reminder', 'coursework', 'exam'] as QuickKind[]) : []
  ).filter((k) => k !== kind);

  return {
    kind,
    also,
    title,
    day: kind === 'spend' ? past : kind === 'coursework' || kind === 'exam' || kind === 'reminder' ? day : null,
    time: mins === null ? undefined : hhmm(mins),
    repeat,
    amount: amount === undefined ? undefined : Math.round(amount * 100) / 100,
    food: GROCERIES.test(raw) || undefined,
    words,
    coursework: kindOf ?? 'Essay',
    moduleId: module?.id,
  };
}

/** What's left once the day, time and money are out: without the joining words, starting with a capital. */
function tidy(text: string, kind: QuickKind): string {
  let t = text.replace(/\s+/g, ' ').trim();
  const lead = /^(?:please |remind me (?:to |about |that )?|remember to |remember |don'?t forget (?:to )?|i (?:need|have) to |add |new |note:? )/i;
  const money = /^(?:i |just |have |'ve )*(?:spent|paid|bought|cost me|cost)\b ?(?:for |on |at )?/i;
  const ask = /^(?:can|could|should) i (?:afford|buy|spend|get)\b ?(?:to spend |to buy |to )?/i;
  for (let i = 0; i < 3; i++) t = t.replace(lead, '').replace(kind === 'spend' ? money : /^$/, '').replace(kind === 'afford' ? ask : /^$/, '').replace(kind === 'afford' ? /^(?:afford) ?/i : /^$/, '').trim();
  if (kind === 'coursework') t = t.replace(/\b(?:is |are )?(?:due|deadline|to be handed in|hand(?:ed)? in)\b(?: (?:in|by|on|at|for))?/gi, ' ');
  t = t.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1');
  for (let i = 0; i < 4; i++) t = t.replace(/(?:^|\s)(?:on|at|by|for|in|due|the|a|an|and|with|is|from|-|–|,|\.|:)$/i, '').replace(/^(?:on|at|by|for|in|due|and|is|-|–|,|\.|:|\?)\s+/i, '').replace(/[\s,;:?–-]+$/, '').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

const PLAIN = new Set(['introduction', 'intro', 'advanced', 'principles', 'methods', 'theory', 'research', 'studies', 'skills', 'module', 'with', 'and', 'the', 'for', 'from', 'into', 'level', 'year', 'part', 'design', 'practice', 'essay', 'report', 'project', 'exam', 'test']);

/** The module a line is about: its code, its name, or a word only its name has. */
export function findModule<M extends Pick<Module, 'id' | 'code' | 'name'>>(text: string, modules: M[]): M | undefined {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9&]+/g, ' ')} `;
  const flat = t.replace(/ /g, '');
  const exact = modules.filter((m) => (m.code.trim().length >= 3 && flat.includes(m.code.toLowerCase().replace(/[^a-z0-9]/g, '')) && /\d/.test(m.code)) || (m.name.length >= 3 && t.includes(` ${m.name.toLowerCase().replace(/[^a-z0-9&]+/g, ' ').trim()} `)));
  if (exact.length === 1) return exact[0];
  const words = t.split(' ').filter((x) => x.length >= 3 && !PLAIN.has(x));
  const hits = modules.filter((m) => {
    const own = m.name.toLowerCase().split(/[^a-z0-9&]+/).filter((x) => x.length >= 3 && !PLAIN.has(x));
    // "psych" for Psychology, "stats" for Statistics, "law" for Contract Law.
    return words.some((x) => own.some((o) => o === x || (x.length >= 4 && o.startsWith(x)) || (x.length >= 5 && x.endsWith('s') && o.startsWith(x.slice(0, -1))) || (o.length >= 5 && x.startsWith(o))));
  });
  return hits.length === 1 ? hits[0] : undefined;
}
