import type { Area } from '../content/routines';
import { tidy } from './text';

const ACHE =
  /\b(?:ach(?:e|es|ed|ing|y)|sore|stiff(?:er|ness)?|hurt(?:s|ing)?|pain(?:s|ful)?|tight|twinge(?:s)?|throbb?ing|seized up|playing up|bad|killing me|gyp|gip|arthritis|creak(?:y|ing)|spasm|crick)\b/;

const AREA_WORDS: [Area, RegExp][] = [
  ['neck', /\bneck\b/],
  ['shoulders', /\bshoulders?\b/],
  ['hands', /\b(?:hands?|fingers?|thumbs?|wrists?|knuckles?)\b/],
  ['knees', /\bknees?\b/],
  ['hips', /\bhips?\b/],
  ['back', /\b(?:lower back|bad back|my back|backache|lumbago|back pain|back ache|spine)\b/],
];

/** "My neck is stiff" means neck. Both an area and a word for discomfort are needed. */
export const findArea = (said: string): Area | null => {
  const text = tidy(said).replace(/\bback up\b|\b(?:call|ring|go|come|get|went) back\b/g, ' ');
  if (/\bbackache\b|\blumbago\b/.test(text)) return 'back';
  if (!ACHE.test(text)) return null;
  return AREA_WORDS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
};
