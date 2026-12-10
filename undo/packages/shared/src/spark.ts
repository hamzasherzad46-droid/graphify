import { z } from 'zod';
import { LINK_PATTERN } from './schemas';

/**
 * Spark: after two people match, an AI host (Claude, called from the server) asks them both the
 * same question. Each answers privately; both answers show once both have replied. Questions start
 * light and get deeper, and are written from their public profiles only, never their chat. When
 * the chemistry bar fills, Spark suggests a first-date idea.
 */

export const SPARK_LEVELS = ['light', 'medium', 'deep'] as const;
export type SparkLevel = (typeof SPARK_LEVELS)[number];
export const SPARK_LEVEL_LABELS: Record<SparkLevel, string> = { light: 'Light', medium: 'Getting to know you', deep: 'Deeper' };

/** A choice question has two options ("would you rather", "this or that"); an open one takes words. */
export const SPARK_KINDS = ['choice', 'open'] as const;
export type SparkKind = (typeof SPARK_KINDS)[number];

/** Answered questions that fill the chemistry bar. */
export const SPARK_ROUNDS_TO_FILL = 6;
/** Questions per match, after which Spark stops asking. */
export const SPARK_MAX_ROUNDS = 12;
export const SPARK_ANSWER_MAX = 300;

/** What the question in round `n` (from 1) is like: light choices first, deeper open questions later. */
export function sparkRoundPlan(n: number): { level: SparkLevel; kind: SparkKind } {
  if (n <= 2) return { level: 'light', kind: 'choice' };
  if (n === 3) return { level: 'medium', kind: 'choice' };
  if (n === 4) return { level: 'medium', kind: 'open' };
  if (n <= SPARK_ROUNDS_TO_FILL) return { level: 'deep', kind: 'open' };
  return n % 2 === 1 ? { level: 'medium', kind: 'choice' } : { level: 'deep', kind: 'open' };
}

export const SparkAnswerInput = z
  .object({
    /** For a choice question: 0 for the first option, 1 for the second. */
    choice: z.union([z.literal(0), z.literal(1)]).nullable().optional(),
    /** For an open question, the answer; for a choice question, an optional comment. */
    text: z
      .string()
      .trim()
      .max(SPARK_ANSWER_MAX, `Keep it under ${SPARK_ANSWER_MAX} characters`)
      .refine((v) => !LINK_PATTERN.test(v), 'Links are not allowed in Spark answers')
      .nullable()
      .optional(),
  })
  .transform((a) => ({ choice: a.choice ?? null, text: a.text ? a.text : null }));
export type SparkAnswerInput = z.input<typeof SparkAnswerInput>;

export interface SparkAnswerDto {
  choice: 0 | 1 | null;
  text: string | null;
}

export interface SparkRoundDto {
  id: string;
  number: number;
  level: SparkLevel;
  kind: SparkKind;
  question: string;
  /** The two options of a choice question; null for an open one. */
  options: [string, string] | null;
  mine: SparkAnswerDto | null;
  /** Their answer, once both have answered; null before that. */
  theirs: SparkAnswerDto | null;
  theyAnswered: boolean;
  revealedAt: string | null;
  createdAt: string;
}

export interface SparkDateIdeaDto {
  title: string;
  idea: string;
  why: string;
  createdAt: string;
}

/**
 * Why Spark is paused: Voice First applies (they're waiting for a voice note from you, or you
 * haven't replied to theirs yet), or the other person can't take part right now.
 */
export type SparkLock = 'voice_first_them' | 'voice_first_you' | 'unavailable';

export interface SparkDto {
  conversationId: string;
  lock: SparkLock | null;
  /** Answered questions so far, and how many fill the bar. */
  progress: { done: number; target: number };
  /** The question waiting for answers, if any. */
  current: SparkRoundDto | null;
  /** Answered questions, newest first. */
  history: SparkRoundDto[];
  dateIdea: SparkDateIdeaDto | null;
  /** A new question can be asked now (no question is waiting and the limit isn't reached). */
  canAskNext: boolean;
  maxRounds: number;
}
