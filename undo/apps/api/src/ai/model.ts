import type { PhotoIssue, SparkKind, SparkLevel } from '@undo/shared';

/**
 * What Spark and Profile Coach ask of the AI. The real one calls Claude (ai/claude.ts); tests use a
 * scripted one. Every method returns output that has already been checked against its schema; the
 * routes still check it against the app's own rules (lengths, links, ids) before using it.
 */
export interface DatingAi {
  coachProfile(request: CoachRequest, signal?: AbortSignal): Promise<AiResult<CoachOutput>>;
  sparkQuestion(request: SparkQuestionRequest, signal?: AbortSignal): Promise<AiResult<SparkQuestionOutput>>;
  sparkDateIdea(request: SparkDateRequest, signal?: AbortSignal): Promise<AiResult<SparkDateOutput>>;
}

export interface AiResult<T> {
  value: T;
  model: string;
  tokensIn: number;
  tokensOut: number;
}

/** Why the AI didn't give a usable answer. */
export type AiFailure =
  /** It couldn't be reached, was overloaded or rate-limited, or timed out: worth trying again later. */
  | 'unavailable'
  /** It declined (its safety systems). */
  | 'refused'
  /** Its answer was cut off or didn't fit the schema. */
  | 'invalid';

export class AiError extends Error {
  constructor(
    readonly failure: AiFailure,
    message: string,
  ) {
    super(message);
    this.name = 'AiError';
  }
}

/** What a profile says, as given to the AI. Only what other members can already see on it. */
export interface ProfileFacts {
  intents: string[];
  interests: string[];
  languages: string[];
  bio: string;
  prompts: Array<{ question: string; answer: string }>;
  /** "Title by Artist". */
  songs: string[];
}

// Profile Coach ---------------------------------------------------------------------------------

export interface CoachRequest {
  about: string;
  profile: ProfileFacts;
  /** Their photos in profile order, as JPEG, already made small enough to send. */
  photos: Buffer[];
  /** Prompts they've answered, by id. */
  answered: Array<{ promptId: string; question: string; answer: string }>;
  /** Prompts they could answer. */
  offered: Array<{ promptId: string; question: string }>;
}

export interface CoachOutput {
  summary: string;
  /** One per photo, numbered from 1 in the order given. */
  photos: Array<{ photo: number; score: number; strengths: string; improvements: string; issues: PhotoIssue[] }>;
  /** Photo numbers in the suggested order. */
  order: number[];
  orderReason: string;
  variety: string;
  bios: string[];
  prompts: Array<{ promptId: string; answer: string; tip: string }>;
}

// Spark -----------------------------------------------------------------------------------------

export interface SparkQuestionRequest {
  round: number;
  level: SparkLevel;
  kind: SparkKind;
  people: [ProfileFacts, ProfileFacts];
  /** Questions already asked in this match, oldest first. */
  asked: string[];
}

export interface SparkQuestionOutput {
  question: string;
  /** Both set for a choice question; ignored for an open one. */
  optionA: string | null;
  optionB: string | null;
}

export interface SparkDateRequest {
  people: [ProfileFacts, ProfileFacts];
  /** Their revealed Spark answers, oldest first ("a" for the first person, "b" for the second). */
  answers: Array<{ question: string; a: string; b: string }>;
  /** Where they are, as on their profiles ("London, United Kingdom"). */
  areas: string[];
}

export interface SparkDateOutput {
  title: string;
  idea: string;
  why: string;
}
