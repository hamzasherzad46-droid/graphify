import { GUIDES, type Device, type Guide } from '../content/guides';
import { PAGES, type Page } from '../content/pages';
import type { Area } from '../content/routines';
import { canShow } from '../content/signoff';
import { isOn } from '../config';
import { findArea } from '../rules/bodyArea';
import { type Emergency, findEmergency } from '../rules/emergency';
import { bestNote, looksLikeQuestion, noteToSave } from '../rules/notes';
import { guidesOn } from '../rules/plan';
import { readReminder } from '../rules/reminders';
import { asksAboutScam } from '../rules/scam';
import { findSecret, type Secret } from '../rules/secrets';
import { tidy } from '../rules/text';
import type { Note, When } from '../state/types';
import type { Turn } from '../../supabase/functions/_shared/contract';
import type { Ai } from './client';

export type Reply =
  | { kind: 'emergency'; which: Exclude<Emergency, null> }
  | { kind: 'save'; text: string; when?: When }
  | { kind: 'secret'; secret: Exclude<Secret, null> }
  | { kind: 'note'; note: Note }
  | { kind: 'noNote' }
  | { kind: 'ache'; area: Area | null }
  | { kind: 'scam' }
  | { kind: 'guide'; guide: Guide }
  | { kind: 'page'; page: Page }
  | { kind: 'health' }
  | { kind: 'answer'; answer: string; steps: string[]; sure: boolean }
  | { kind: 'unsure' };

const words = (text: string): Set<string> => new Set(tidy(text).split(/[^a-z0-9]+/));

const HEALTH =
  /\b(?:pain|pains|painful|ache|aches|hurts?|sore|stiff|dizzy|medicines?|medication|pills?|painkillers?|paracetamol|ibuprofen|statins?|blood|doctor|gp|pharmacist|arthritis|osteoporosis|calcium|vitamin|vitamins|protein|exercises?|physio|symptoms?|cough|fever|rash|swollen|diabetes|cholesterol|infection|allerg(?:y|ic)|falls?|fallen|fell|sleep(?:ing)?|headaches?)\b/;

const MEDICINE =
  /\b(?:medicines?|medication|pills?|painkillers?|paracetamol|ibuprofen|aspirin|codeine|naproxen|statins?|antibiotics?|dose|dosage|mg|side effects?|prescriptions?|tablets)\b/;

/** "Tablet" on its own is a gadget. "Tablets" are nearly always medicine. */
const GADGET = /\b(?:phone|app|screen|button|website|tablet|wifi|wi-fi|call|internet|email)\b/;

/** Health questions never reach the AI when a rule can spot them first. */
export const asksAboutHealth = (said: string): boolean => {
  const text = tidy(said);
  return (HEALTH.test(text) || MEDICINE.test(text)) && !GADGET.test(text);
};

/** The approved page that shares the most words with the question. */
export const matchPage = (said: string, preview: boolean): Page | null => {
  if (MEDICINE.test(tidy(said))) return null;
  const spoken = words(said);
  const scored = PAGES.filter((page) => canShow(page, preview) && (!page.feature || isOn(page.feature)))
    .map((page) => ({ page, hits: page.words.filter((word) => spoken.has(word)).length }))
    .filter(({ hits }) => hits > 0)
    .sort((a, b) => b.hits - a.hits);
  return scored[0]?.page ?? null;
};

/** Two matching words, so "small" on its own does not open a guide. */
export const matchGuide = (said: string, device: Device | null, preview: boolean): Guide | null => {
  const spoken = words(said);
  const named: Device | null = /\b(?:tv|telly|television)\b/.test(tidy(said))
    ? 'tv'
    : /\b(?:alexa|smart speaker|echo)\b/.test(tidy(said))
      ? 'speaker'
      : /\b(?:ipad|tablet)\b/.test(tidy(said))
        ? 'tablet'
        : device;
  if (!named) return null;
  const scored = guidesOn(preview)
    .filter((guide) => guide.device === named)
    .map((guide) => ({ guide, hits: guide.words.filter((word) => spoken.has(word)).length }))
    .filter(({ hits }) => hits >= 2)
    .sort((a, b) => b.hits - a.hits);
  return scored[0]?.guide ?? null;
};

export interface Context {
  notes: Note[];
  device: Device | null;
  history: Turn[];
  preview: boolean;
}

/** Everything the phone can answer by itself, in order of how much it matters. */
export const answerHere = (said: string, { notes, device, preview }: Context): Reply | null => {
  const emergency = findEmergency(said);
  if (emergency) return { kind: 'emergency', which: emergency };

  const secret = findSecret(said);
  const job = readReminder(said);
  if (job) return secret ? { kind: 'secret', secret } : { kind: 'save', ...job };
  const save = noteToSave(said);
  if (save) return secret ? { kind: 'secret', secret } : { kind: 'save', text: save };

  const note = looksLikeQuestion(said) ? bestNote(said, notes) : null;
  if (note) return { kind: 'note', note };

  if (asksAboutScam(said)) return { kind: 'scam' };
  // Never send a PIN, password or card number anywhere.
  if (secret && /\d{3,}/.test(said)) return { kind: 'secret', secret };

  const area = findArea(said);
  if (area && !looksLikeQuestion(said)) return { kind: 'ache', area };

  if (asksAboutHealth(said) || area) {
    const page = matchPage(said, preview);
    return page ? { kind: 'page', page } : { kind: 'health' };
  }

  const guide = matchGuide(said, device, preview);
  return guide ? { kind: 'guide', guide } : null;
};

/** Rules first, then the AI for what is left. */
export const answer = async (said: string, context: Context, ai: Ai): Promise<Reply> => {
  const here = answerHere(said, context);
  if (here) return here;

  const result = await ai<'ask'>({
    task: 'ask',
    said,
    device: context.device,
    history: context.history,
  });
  switch (result.kind) {
    case 'urgent':
      return { kind: 'emergency', which: 'medical' };
    case 'tech':
    case 'chat':
      return { kind: 'answer', answer: result.answer, steps: result.steps, sure: result.sure };
    case 'health': {
      const page = PAGES.find((p) => p.id === result.page && canShow(p, context.preview));
      return page && (!page.feature || isOn(page.feature)) ? { kind: 'page', page } : { kind: 'health' };
    }
    case 'ache':
      return { kind: 'ache', area: result.area };
    case 'scam':
      return { kind: 'scam' };
    case 'save': {
      const secret = findSecret(said);
      return secret ? { kind: 'secret', secret } : { kind: 'save', text: said };
    }
    case 'note': {
      if (context.notes.length === 0) return { kind: 'noNote' };
      const { id } = await ai<'find_note'>({
        task: 'find_note',
        question: said,
        notes: context.notes.slice(-300).map(({ id, text }) => ({ id, text })),
      });
      const note = context.notes.find((n) => n.id === id);
      return note ? { kind: 'note', note } : { kind: 'noNote' };
    }
    case 'other':
      return { kind: 'unsure' };
  }
};

export const allGuideIds = (): string[] => GUIDES.map((guide) => guide.id);
