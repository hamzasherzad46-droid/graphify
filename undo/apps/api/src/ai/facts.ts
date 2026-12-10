import { COUNTRIES, INTENT_TAG_LABELS, interestLabel, LANGUAGES, sortIntents, type SongDto } from '@undo/shared';
import type { Queryable } from '../db';
import { HttpError } from '../errors';
import { promptsJson, toPromptDtos } from '../profiles/prompts';
import { songLine, songsJson } from '../profiles/soundtrack';
import { AiError, type ProfileFacts } from './model';

const LANGUAGE_NAMES = new Map(LANGUAGES.map((l) => [l.code, l.name]));
const COUNTRY_NAMES = new Map(COUNTRIES.map((c) => [c.code, c.name]));

export interface LoadedFacts {
  facts: ProfileFacts;
  /** Their saved prompt answers, by id (only prompts still offered). */
  prompts: Array<{ promptId: string; question: string; answer: string }>;
  /** "London, United Kingdom": the town or city on their profile. */
  area: string;
}

/**
 * What someone's profile says, for Spark and Profile Coach: only what other members can already
 * see on it (never their chat, location, age, gender or anything private). Null without a profile.
 */
export async function loadFacts(db: Queryable, userId: string): Promise<LoadedFacts | null> {
  const { rows } = await db.query<{
    bio: string;
    city: string;
    country_code: string;
    intents: string[];
    interests: string[];
    languages: string[];
    prompts: Array<{ promptId: string; answer: string }>;
    songs: SongDto[];
  }>(
    `select p.bio, p.city, p.country_code, p.intents, p.interests, p.languages,
            ${promptsJson('p.user_id')} as prompts, ${songsJson('p.user_id')} as songs
       from profiles p where p.user_id = $1`,
    [userId],
  );
  const r = rows[0];
  if (!r) return null;
  const prompts = toPromptDtos(r.prompts);
  return {
    facts: {
      intents: sortIntents(r.intents).map((t) => INTENT_TAG_LABELS[t]),
      interests: r.interests.map(interestLabel),
      languages: r.languages.map((c) => LANGUAGE_NAMES.get(c) ?? c),
      bio: r.bio,
      prompts: prompts.map((p) => ({ question: p.question, answer: p.answer })),
      songs: r.songs.map(songLine),
    },
    prompts,
    area: `${r.city}, ${COUNTRY_NAMES.get(r.country_code.trim()) ?? r.country_code.trim()}`,
  };
}

/** Turns an AI failure into what the app shows. `what` is the feature's name ("Spark"). */
export function aiHttpError(err: unknown, what: string): unknown {
  if (!(err instanceof AiError)) return err;
  if (err.failure === 'unavailable') {
    return new HttpError(503, 'ai_unavailable', `${what} can’t reach its AI right now. Try again in a minute.`);
  }
  if (err.failure === 'refused') return new HttpError(422, 'ai_declined', `${what} couldn’t help with this one.`);
  return new HttpError(502, 'ai_failed', `${what} couldn’t finish. Try again.`);
}

/** Shortens text the AI wrote to at most `max` characters, at a word where it can. */
export function clip(text: string, max: number): string {
  const t = text.trim().replace(/\s+/g, ' ');
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
