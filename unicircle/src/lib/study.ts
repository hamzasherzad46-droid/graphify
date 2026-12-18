/**
 * The study path for one lecture: recorded → summary → flashcards → quiz.
 * Every screen in the journey reads the same steps from here, so they always agree on what's next.
 */
import { useState } from 'react';
import { router } from 'expo-router';
import type { AppState, Deck, Lecture, Quiz } from '@/data/types';
import { actions, dueCards, getState } from '@/store';
import { ai } from '@/ai';
import { uid } from '@/lib/id';

export type StepKey = 'notes' | 'summary' | 'cards' | 'quiz';

export interface Step {
  key: StepKey;
  label: string;
  done: boolean;
  /** A few words on where this step is at, e.g. "12 cards" or "Best 5/6". */
  detail: string;
}

export interface Journey {
  steps: Step[];
  /** The first step not done yet, or undefined when the whole path is done. */
  next?: Step;
  done: number;
  deck?: Deck;
  quiz?: Quiz;
  /** Cards in this lecture's deck due today. */
  due: number;
}

export const lectureDeck = (s: AppState, lectureId: string) => s.decks.find((d) => d.lectureId === lectureId);
export const lectureQuiz = (s: AppState, lectureId: string) => s.quizzes.find((q) => q.lectureId === lectureId);
export const hasMaterial = (l: Lecture) => l.transcript.trim().length > 0;

export function journey(s: AppState, l: Lecture): Journey {
  const deck = lectureDeck(s, l.id);
  const quiz = lectureQuiz(s, l.id);
  const best = quiz?.attempts.length ? Math.max(...quiz.attempts.map((a) => a.score)) : undefined;
  const known = deck ? deck.cards.filter((c) => c.box >= 1).length : 0;
  const steps: Step[] = [
    { key: 'notes', label: l.audioUri ? 'Recorded' : 'Notes', done: hasMaterial(l), detail: hasMaterial(l) ? (l.audioUri ? 'Written out' : 'Added') : l.audioUri ? 'Transcribe' : 'Add notes' },
    { key: 'summary', label: 'Summary', done: !!l.summary, detail: l.summary ? `${l.summary.keyPoints.length} key points` : 'Not yet' },
    {
      key: 'cards',
      label: 'Cards',
      done: !!deck?.reviewedAt,
      detail: !deck ? 'Not made' : deck.reviewedAt ? `${known}/${deck.cards.length} known` : `${deck.cards.length} cards`,
    },
    {
      key: 'quiz',
      label: 'Quiz',
      done: best !== undefined,
      detail: !quiz ? 'Not made' : best !== undefined ? `Best ${best}/${quiz.questions.length}` : `${quiz.questions.length} questions`,
    },
  ];
  const next = steps.find((x) => !x.done);
  return { steps, next, done: steps.filter((x) => x.done).length, deck, quiz, due: deck ? dueCards(deck) : 0 };
}

/** What the main button on a lecture should say and do next. */
export function nextAction(j: Journey): { label: string; icon: string; kind: 'notes' | 'summary' | 'build' | 'cards' | 'quiz' | 'review' | 'retake' } {
  const n = j.next?.key;
  if (n === 'notes') return { label: 'Add your notes', icon: 'create-outline', kind: 'notes' };
  if (n === 'summary') return { label: 'Summarise lecture', icon: 'sparkles', kind: 'summary' };
  if (!j.deck && !j.quiz) return { label: 'Make flashcards & quiz', icon: 'sparkles', kind: 'build' };
  if (!j.deck) return { label: 'Make flashcards', icon: 'sparkles', kind: 'build' };
  if (!j.quiz) return { label: 'Make the quiz', icon: 'sparkles', kind: 'build' };
  // Too little material to make anything from: more notes are the way forward.
  if (!j.deck.cards.length && !j.quiz.questions.length) return { label: 'Add more notes', icon: 'create-outline', kind: 'notes' };
  if (n === 'cards') return { label: `Review ${j.deck.cards.length} flashcards`, icon: 'layers', kind: 'cards' };
  if (n === 'quiz') return { label: `Take the quiz · ${j.quiz.questions.length} questions`, icon: 'help-buoy', kind: 'quiz' };
  if (j.due > 0) return { label: `Review ${j.due} due ${j.due === 1 ? 'card' : 'cards'}`, icon: 'layers', kind: 'review' };
  return { label: 'Retake the quiz', icon: 'refresh', kind: 'retake' };
}

/**
 * Makes whatever is missing from a lecture's study set (flashcards and quiz) in one go, from the
 * transcript plus the sentences the student starred. Returns the deck and quiz ids.
 */
export async function buildStudySet(lectureId: string): Promise<{ deckId?: string; quizId?: string }> {
  const s = getState();
  const l = s.lectures.find((x) => x.id === lectureId);
  if (!l || !hasMaterial(l)) return {};
  const material = [l.transcript, ...l.highlights].join(' ');
  const deck = lectureDeck(s, l.id);
  const quiz = lectureQuiz(s, l.id);
  const [cards, questions] = await Promise.all([deck ? null : ai.flashcards(material), quiz ? null : ai.quiz(material)]);
  // Check again in case the set was made while we waited (a double tap, or another screen).
  const now = getState();
  const deckId =
    lectureDeck(now, l.id)?.id ??
    (cards ? actions.addDeck({ moduleId: l.moduleId, title: l.title, lectureId: l.id, cards: cards.map((c) => ({ ...c, id: uid('fc') })) }) : undefined);
  const quizId =
    lectureQuiz(now, l.id)?.id ??
    (questions
      ? actions.addQuiz({ moduleId: l.moduleId, title: l.title, lectureId: l.id, questions: questions.map((q) => ({ ...q, id: uid('q') })), attempts: [] })
      : undefined);
  return { deckId, quizId };
}

/**
 * Runs a lecture's next step from anywhere (Study, Today): opens the cards or quiz, or makes
 * whatever is missing first. `busy` is the id of the lecture being worked on.
 */
export function useStudyStep() {
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (lectureId: string) => {
    const s = getState();
    const l = s.lectures.find((x) => x.id === lectureId);
    if (!l) return;
    const j = journey(s, l);
    const n = nextAction(j);
    if (n.kind === 'notes') return router.push({ pathname: '/add', params: { type: 'lecture', lectureId } });
    if (n.kind === 'summary') {
      setBusy(lectureId);
      const summary = await ai.summarise(l.transcript, l.title);
      actions.updateLecture(l.id, (x) => ({ ...x, summary }));
      setBusy(null);
      return router.push(`/lecture/${l.id}`);
    }
    if (n.kind === 'build') {
      setBusy(lectureId);
      const ids = await buildStudySet(l.id);
      setBusy(null);
      if (ids.deckId) router.push(`/deck/${ids.deckId}`);
      return;
    }
    if ((n.kind === 'cards' || n.kind === 'review') && j.deck) return router.push(`/deck/${j.deck.id}`);
    if (j.quiz) router.push(`/quiz/${j.quiz.id}`);
  };
  return { run, busy };
}

/** The lecture to carry on with: the newest one whose path isn't finished, or with cards due. */
export function continueLecture(s: AppState): { lecture: Lecture; j: Journey } | undefined {
  const sorted = [...s.lectures].sort((a, b) => b.date.localeCompare(a.date));
  for (const l of sorted) {
    const j = journey(s, l);
    if (j.next && hasMaterial(l)) return { lecture: l, j };
  }
  for (const l of sorted) {
    const j = journey(s, l);
    if (j.due > 0) return { lecture: l, j };
  }
  return undefined;
}
