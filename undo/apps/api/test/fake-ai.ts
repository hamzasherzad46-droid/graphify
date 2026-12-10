import { AiError, type AiResult, type CoachOutput, type CoachRequest, type DatingAi, type SparkDateOutput, type SparkDateRequest, type SparkQuestionOutput, type SparkQuestionRequest } from '../src/ai/model';

type Step<T> = T | AiError | ((request: never) => T);

/** A stand-in for Claude: answers from a queue (or a sensible default) and records every request. */
export class ScriptedAi implements DatingAi {
  readonly coachRequests: CoachRequest[] = [];
  readonly questionRequests: SparkQuestionRequest[] = [];
  readonly dateRequests: SparkDateRequest[] = [];
  readonly coachQueue: Array<Step<CoachOutput>> = [];
  readonly questionQueue: Array<Step<SparkQuestionOutput>> = [];
  readonly dateQueue: Array<Step<SparkDateOutput>> = [];
  /** Milliseconds each call takes, to test overlapping requests. */
  delayMs = 0;

  private async answer<T>(queue: Array<Step<T>>, fallback: T, request: unknown): Promise<AiResult<T>> {
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    const next = queue.length ? queue.shift()! : fallback;
    if (next instanceof AiError) throw next;
    const value = typeof next === 'function' ? (next as (r: unknown) => T)(request) : next;
    return { value, model: 'scripted-model', tokensIn: 100, tokensOut: 50 };
  }

  coachProfile(r: CoachRequest): Promise<AiResult<CoachOutput>> {
    this.coachRequests.push(r);
    return this.answer(this.coachQueue, defaultCoach(r.photos.length), r);
  }

  sparkQuestion(r: SparkQuestionRequest): Promise<AiResult<SparkQuestionOutput>> {
    this.questionRequests.push(r);
    const fallback: SparkQuestionOutput =
      r.kind === 'choice'
        ? { question: `Round ${r.round}: which would you pick?`, optionA: `Option A${r.round}`, optionB: `Option B${r.round}` }
        : { question: `Round ${r.round}: what matters most to you about weekends?`, optionA: null, optionB: null };
    return this.answer(this.questionQueue, fallback, r);
  }

  sparkDateIdea(r: SparkDateRequest): Promise<AiResult<SparkDateOutput>> {
    this.dateRequests.push(r);
    return this.answer(
      this.dateQueue,
      { title: 'Market morning', idea: 'Meet at a busy weekend food market and pick one stall each to try.', why: 'You both love trying new food.' },
      r,
    );
  }
}

/** A complete, valid review of `n` photos: the last photo first. */
export function defaultCoach(n: number): CoachOutput {
  return {
    summary: 'A warm profile with a clear first photo to build on.',
    photos: Array.from({ length: n }, (_, i) => ({
      photo: i + 1,
      score: 7 - i,
      strengths: `Photo ${i + 1}: your face is easy to see.`,
      improvements: `Photo ${i + 1}: try softer daylight.`,
      issues: i === 0 ? ['lighting'] : [],
    })),
    order: Array.from({ length: n }, (_, i) => n - i),
    orderReason: 'Lead with the clearest solo photo.',
    variety: 'Add a photo of you doing something you love.',
    bios: ['Bio one in your voice.', 'Bio two in your voice.', 'Bio three in your voice.'],
    prompts: [{ promptId: 'perfect_sunday', answer: 'Coffee, a long walk and a film.', tip: 'Be specific.' }],
  };
}
