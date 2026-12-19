/**
 * UniCircle AI client.
 *
 * UniCircle AI runs on the UniCircle server (Cloudflare Workers AI today; see chat-worker/src/ai.js),
 * so no AI key ships in the app. The server counts each request against your plan's monthly
 * allowance. When AI isn't available (offline, no account yet, a university email not confirmed, or
 * this month's allowance used up), the on-device tools in ./local run instead, and the app says so:
 * they pick sentences from your own notes and aren't called AI.
 */
import { router } from 'expo-router';
import type { Assignment, Exam, Flashcard, LectureSummary, MockMark, MockQuestion, PlanInfo, QuizQuestion, RevisionTask, TranscriptSegment, UsageKind } from '@/data/types';
import { actions, getState, saveNow } from '@/store';
import { ask } from '@/lib/confirm';
import { ApiError, serverCall, setPlan, socialAvailable, uploadRecording } from '@/lib/social';
import { showToast } from '@/lib/toast';
import * as local from './local';

/** The server has UniCircle AI, and this account is allowed to use it. */
export function aiAvailable(): boolean {
  const s = getState();
  return socialAvailable && !!s.plan?.ai && !s.plan.aiNeedsVerify && !s.account?.suspended;
}

/** UniCircle AI will answer: it's available and the student hasn't said no to it. */
export function aiReady(): boolean {
  return aiAvailable() && getState().aiConsent !== false;
}

/**
 * Nothing is sent to UniCircle AI until the student says yes, once (App Store rule 5.1.2(i)).
 * They can change their mind on the plan screen.
 */
let asking: Promise<boolean> | null = null;
export function ensureAiConsent(): Promise<boolean> {
  if (!aiAvailable()) return Promise.resolve(false);
  const c = getState().aiConsent;
  if (c !== undefined) return Promise.resolve(c);
  asking ??= ask(
    'Use UniCircle AI?',
    'To make summaries, flashcards, quizzes, mock exams, answers and transcripts, and to mark mock exam answers, the notes, answers or recording needed are sent to the UniCircle server and processed by Cloudflare Workers AI. Nothing is kept there or used to train AI. If you say no, your phone’s own study tools are used instead. You can change this in Profile → Plan and AI.',
    'Use UniCircle AI',
    'Not now',
  ).then((yes) => {
    actions.setAiConsent(yes);
    saveNow();
    asking = null;
    return yes;
  });
  return asking;
}

/** This month's allowance left for one kind of AI work, or null when unknown. */
export function aiLeft(kind: UsageKind, plan: PlanInfo | undefined = getState().plan): number | null {
  if (!plan) return null;
  return Math.max(0, plan.limits[kind] - plan.used[kind]);
}

/**
 * Words for the study tools that stay honest about what's running: "AI" only when UniCircle AI will
 * answer; the on-device tools pick sentences from the student's own notes.
 */
export const AI_WORDS = {
  get assistant() {
    return aiReady() ? 'UniCircle AI' : 'Ask your notes';
  },
  get ask() {
    return aiReady() ? 'Ask AI' : 'Ask your notes';
  },
  get askLecture() {
    return aiReady() ? 'Ask AI about this lecture' : 'Ask about this lecture';
  },
  get examPractice() {
    return aiReady() ? 'Practise an exam question with AI' : 'Practise an exam question';
  },
  get guidance() {
    return aiReady() ? 'AI guidance' : 'Suggested plan';
  },
  get footer() {
    const s = getState();
    if (aiReady()) return `UniCircle AI · ${s.plan?.plan === 'plus' ? 'Plus' : 'Free'} plan`;
    if (s.plan?.ai && s.plan.aiNeedsVerify) return 'Confirm your university email in Circle to use UniCircle AI';
    return 'Study tools run on your phone · works offline';
  },
  summaryTag: (by?: string) => (by === 'cloud' ? 'Summarised by UniCircle AI' : 'Key points picked from your notes'),
};

const LIMIT_WORDS: Record<UsageKind, string> = {
  summaries: 'AI summaries',
  flashcardSets: 'AI flashcard sets',
  quizzes: 'AI quizzes',
  assistant: 'AI assistant requests',
  transcribeMinutes: 'transcription minutes',
};

/** Tells the student once why AI wasn't used, and what happened instead. */
const told = new Set<string>();
function explain(e: unknown, kind: UsageKind) {
  if (!(e instanceof ApiError)) return;
  const key = `${e.code}:${kind}`;
  if (told.has(key)) return;
  told.add(key);
  const plus = getState().plan?.plan === 'plus';
  if (e.code === 'limit')
    showToast({
      title: `You’ve used this month’s ${LIMIT_WORDS[kind]}`,
      body: plus ? 'Your phone’s own study tools did this one. Your allowance resets on the 1st.' : 'Your phone’s own study tools did this one. Plus gives you more each month.',
      icon: 'hourglass-outline',
      ...(plus ? {} : { action: { label: 'See Plus', onPress: () => router.push('/plus') } }),
    });
  else if (e.code === 'verify')
    showToast({ title: 'Confirm your university email for AI', body: 'Your phone’s own study tools did this one. Confirm your email in the Circle tab.', icon: 'school-outline' });
  else if (e.code === 'busy') showToast({ title: 'UniCircle AI is busy', body: e.message, icon: 'time-outline', quiet: true });
}

async function withFallback<T>(kind: UsageKind, cloud: () => Promise<T>, device: () => T): Promise<T> {
  if (!(await ensureAiConsent())) {
    // Small delay so on-device results feel considered rather than jarring.
    await new Promise((r) => setTimeout(r, 450));
    return device();
  }
  try {
    return await cloud();
  } catch (e) {
    explain(e, kind);
    if (!(e instanceof ApiError)) console.warn('[ai] using on-device tools:', e);
    return device();
  }
}

/** Calls an AI task on the server and keeps the plan's usage up to date. */
async function run<T>(task: string, body: unknown): Promise<T> {
  const r = await serverCall<T & { quota?: PlanInfo }>(`/api/ai/${task}`, 'POST', body);
  setPlan(r.quota);
  return r;
}

export const ai = {
  summarise: (transcript: string, title: string) =>
    withFallback<LectureSummary>(
      'summaries',
      async () => {
        const r = await run<Omit<LectureSummary, 'generatedBy'>>('summarise', { text: transcript, title });
        return { overview: r.overview, keyPoints: r.keyPoints, important: r.important, terms: r.terms, topics: r.topics, generatedBy: 'cloud' };
      },
      () => local.summarise(transcript),
    ),

  flashcards: (text: string) =>
    withFallback<Omit<Flashcard, 'id'>[]>(
      'flashcardSets',
      async () => {
        const { cards } = await run<{ cards: { front: string; back: string }[] }>('flashcards', { text, count: 12 });
        const now = new Date().toISOString();
        return cards.map((c) => ({ front: c.front, back: c.back, box: 0, due: now }));
      },
      () => local.flashcards(text),
    ),

  quiz: (text: string) =>
    withFallback<Omit<QuizQuestion, 'id'>[]>(
      'quizzes',
      async () => (await run<{ questions: Omit<QuizQuestion, 'id'>[] }>('quiz', { text, count: 6 })).questions.map((q) => ({ prompt: q.prompt, options: q.options, answer: q.answer, explanation: q.explanation })),
      () => local.quiz(text),
    ),

  ask: (question: string, history: { role: 'user' | 'assistant'; text: string }[], material: { title: string; text: string }[], _profile?: { course: string; level: string }) =>
    withFallback<{ text: string; sources: string[]; quotes?: { title: string; quote: string }[]; byAi?: boolean }>(
      'assistant',
      async () => {
        const r = await run<{ text: string; sources: string[]; quotes: { title: string; quote: string }[] }>('ask', { question, history: history.slice(-6), material });
        return { text: r.text, sources: r.sources, quotes: r.quotes, byAi: true };
      },
      () => local.answer(question, material),
    ),

  assignment: (a: Assignment, moduleName: string) =>
    withFallback<ReturnType<typeof local.assignmentGuidance> & { byAi?: boolean }>(
      'assistant',
      async () => {
        const r = await run<ReturnType<typeof local.assignmentGuidance>>('assignment', { assignment: { ...a, milestones: undefined }, moduleName, today: new Date().toISOString() });
        return { plan: r.plan, tips: r.tips, feedback: r.feedback, byAi: true };
      },
      () => local.assignmentGuidance(a),
    ),

  /** A timed mock exam paper from the module's notes. */
  mock: (text: string, title: string, minutes: number, mcq: number, written: number, notes = text) =>
    withFallback<{ questions: Omit<MockQuestion, 'id'>[]; madeBy: 'cloud' | 'device' }>(
      'quizzes',
      async () => ({ questions: (await run<{ questions: Omit<MockQuestion, 'id'>[] }>('mock', { text, title, minutes, mcq, written })).questions, madeBy: 'cloud' }),
      () => ({ questions: local.mock(notes, mcq, written), madeBy: 'device' }),
    ),

  /** Marks written answers against their mark schemes. */
  mark: (questions: { prompt: string; marks: number; modelAnswer?: string; markScheme?: string[]; answer: string }[]) =>
    withFallback<{ results: MockMark[]; markedBy: 'cloud' | 'device' }>(
      'assistant',
      async () => {
        const { results } = await run<{ results: MockMark[] }>('mark', { questions });
        if (results.length !== questions.length) throw new Error('marking incomplete');
        return { results, markedBy: 'cloud' };
      },
      () => ({ results: local.mark(questions), markedBy: 'device' }),
    ),

  /** An AI revision plan is part of Plus; everyone else gets the plan worked out on the phone. */
  revisionPlan: (exam: Exam) => {
    const plus = !!getState().plan?.features.revisionPlan;
    return withFallback<Omit<RevisionTask, 'id'>[]>(
      'assistant',
      async () => {
        if (!plus) throw new Error('plus-only');
        return (await run<{ tasks: Omit<RevisionTask, 'id'>[] }>('revisionPlan', { exam: { title: exam.title, date: exam.date, format: exam.format, topics: exam.topics }, today: new Date().toISOString() })).tasks;
      },
      () => local.revisionPlan(exam),
    );
  },

  /**
   * Lecture recordings are transcribed by UniCircle AI, with timestamps. Returns null when that isn't
   * possible (no AI, offline, or not enough minutes left), so the caller can keep what it has.
   */
  transcribe: async (audioUri: string, seconds: number): Promise<{ text: string; segments: TranscriptSegment[] } | null> => {
    if (!(await ensureAiConsent())) return null;
    try {
      const r = await uploadRecording(audioUri, seconds);
      return { text: r.text, segments: r.segments };
    } catch (e) {
      if (e instanceof ApiError && e.code === 'limit') {
        showToast({
          title: 'Not enough transcription minutes left',
          body: e.message,
          icon: 'hourglass-outline',
          ...(getState().plan?.plan === 'plus' ? {} : { action: { label: 'See Plus', onPress: () => router.push('/plus') } }),
        });
      } else explain(e, 'transcribeMinutes');
      if (!(e instanceof ApiError) || !['limit', 'verify'].includes(e.code || '')) console.warn('[ai] transcription failed:', e);
      return null;
    }
  },
};
