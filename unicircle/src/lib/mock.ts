/**
 * Timed mock exams: a paper made from a module's lecture notes, sat against the clock, then marked.
 * Multiple choice is marked on the phone; written answers are marked by UniCircle AI against the
 * mark scheme (or, without AI, by checking which of the scheme's points they cover).
 */
import type { AppState, MockExam, MockMark } from '@/data/types';
import { ai } from '@/ai';
import { actions, getState, saveNow } from '@/store';
import { uid } from '@/lib/id';

export const MOCK_LENGTHS = [
  { label: '15 min', minutes: 15, mcq: 6, written: 1 },
  { label: '30 min', minutes: 30, mcq: 8, written: 2 },
  { label: '60 min', minutes: 60, mcq: 12, written: 4 },
] as const;
export type MockLength = (typeof MOCK_LENGTHS)[number]['label'];

/** The most a paper is made from: about four lectures' worth (the server condenses longer notes). */
const MATERIAL_MAX = 72_000;
const MIN_NOTES = 300;
const MIN = 60_000;

export class MockError extends Error {
  code: 'notes' | 'empty';
  constructor(code: MockError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

/** A module's lecture notes, newest first: transcripts, or the summary when there's no transcript. */
export function materialFor(s: AppState, moduleId: string) {
  const lectures = s.lectures.filter((l) => l.moduleId === moduleId).sort((a, b) => b.date.localeCompare(a.date));
  const parts = lectures
    .map((l) => ({ title: l.title, body: l.transcript.trim() || [l.summary?.overview, ...(l.summary?.keyPoints || [])].filter(Boolean).join(' ') }))
    .filter((x) => x.body);
  // With lecture titles for UniCircle AI; the phone's own engine works from sentences, so notes only.
  const text = parts.map((x) => `Lecture: ${x.title}\n${x.body}`).join('\n\n').slice(0, MATERIAL_MAX);
  const notes = parts.map((x) => x.body).join('\n\n').slice(0, MATERIAL_MAX);
  return { text, notes, lectures: lectures.length, enough: notes.length >= MIN_NOTES };
}

export const mocksFor = (s: AppState, moduleId?: string) => (s.mocks || []).filter((m) => !moduleId || m.moduleId === moduleId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

export async function makeMock(opts: { moduleId: string; examId?: string; length: MockLength }): Promise<MockExam> {
  const s = getState();
  const len = MOCK_LENGTHS.find((l) => l.label === opts.length) ?? MOCK_LENGTHS[1];
  const mod = s.modules.find((m) => m.id === opts.moduleId);
  const exam = s.exams.find((e) => e.id === opts.examId);
  const { text, notes, enough } = materialFor(s, opts.moduleId);
  if (!enough) throw new MockError('notes', 'Add some lecture notes for this module first: a mock exam is made from them.');
  const title = exam?.title || mod?.name || 'Mock exam';
  const r = await ai.mock(text, title, len.minutes, len.mcq, len.written, notes);
  const questions = r.questions.map((q) => ({ ...q, id: uid('q') }));
  if (questions.length < 2) throw new MockError('empty', 'There isn’t enough in your notes for this module to make a mock exam yet. Add more lecture notes and try again.');
  const m: MockExam = {
    id: uid('mock'),
    moduleId: opts.moduleId,
    examId: exam?.id,
    title,
    minutes: len.minutes,
    createdAt: new Date().toISOString(),
    madeBy: r.madeBy,
    questions,
    answers: {},
  };
  actions.addMock(m);
  saveNow();
  return m;
}

export function startMock(id: string) {
  const now = Date.now();
  actions.updateMock(id, (m) => (m.startedAt ? m : { ...m, startedAt: new Date(now).toISOString(), endsAt: now + m.minutes * MIN }));
  saveNow();
}

export function answerMock(id: string, qid: string, a: { choice?: number; text?: string }) {
  actions.updateMock(id, (m) => (m.submittedAt ? m : { ...m, answers: { ...m.answers, [qid]: { ...m.answers[qid], ...a } } }));
}

export const answered = (m: MockExam, qid: string) => {
  const a = m.answers[qid];
  return a?.choice != null || !!a?.text?.trim();
};

/** Hands the paper in (by the student, or when time's up) and marks it. */
export async function submitMock(id: string, timedOut = false) {
  const m = getState().mocks?.find((x) => x.id === id);
  if (!m || m.submittedAt) return;
  const now = Date.now();
  // Time's up: the paper is handed in at the end time, even if the app was closed then.
  const at = timedOut && m.endsAt ? Math.min(now, m.endsAt) : now;
  actions.updateMock(id, (x) => ({ ...x, submittedAt: new Date(at).toISOString(), timedOut }));
  actions.studied();
  saveNow();
  await markMock(id);
}

const marking = new Set<string>();
export const isMarking = (id: string) => marking.has(id);

/** Marks a handed-in paper. Safe to call again (for example after the app was closed while marking). */
export async function markMock(id: string) {
  const m = getState().mocks?.find((x) => x.id === id);
  if (!m || !m.submittedAt || m.marks || marking.has(id)) return;
  marking.add(id);
  try {
    const marks: Record<string, MockMark> = {};
    for (const q of m.questions)
      if (q.type === 'mcq') {
        const right = m.answers[q.id]?.choice === q.answer;
        marks[q.id] = { score: right ? q.marks : 0, marks: q.marks };
      }
    // Only answers with something in them are sent to be marked; blank ones score 0.
    const written = m.questions.filter((q) => q.type === 'written');
    const toMark = written.filter((q) => answered(m, q.id));
    for (const q of written) if (!answered(m, q.id)) marks[q.id] = { score: 0, marks: q.marks, feedback: 'No answer given.' };
    let markedBy: MockExam['markedBy'] = 'device';
    if (toMark.length) {
      const r = await ai.mark(toMark.map((q) => ({ prompt: q.prompt, marks: q.marks, modelAnswer: q.modelAnswer, markScheme: q.markScheme, answer: m.answers[q.id]?.text ?? '' })));
      markedBy = r.markedBy;
      toMark.forEach((q, i) => {
        const x = r.results[i];
        marks[q.id] = { score: Math.max(0, Math.min(q.marks, Math.round(x?.score ?? 0))), marks: q.marks, feedback: x?.feedback };
      });
    }
    const total = m.questions.reduce((a, q) => a + q.marks, 0);
    const score = m.questions.reduce((a, q) => a + (marks[q.id]?.score ?? 0), 0);
    actions.updateMock(id, (x) => ({ ...x, marks, markedBy: written.length ? markedBy : undefined, score, total }));
    saveNow();
  } finally {
    marking.delete(id);
  }
}

/** The same paper again, from the start. Returns the new one's id. */
export function retakeMock(id: string): string | null {
  const m = getState().mocks?.find((x) => x.id === id);
  if (!m) return null;
  const copy: MockExam = { id: uid('mock'), moduleId: m.moduleId, examId: m.examId, title: m.title, minutes: m.minutes, createdAt: new Date().toISOString(), madeBy: m.madeBy, questions: m.questions, answers: {} };
  actions.addMock(copy);
  saveNow();
  return copy.id;
}

/** Hands in papers whose time ran out while the app was elsewhere. Run every second. */
export function checkMockTimes(now = Date.now()) {
  for (const m of getState().mocks || []) {
    if (m.startedAt && !m.submittedAt && m.endsAt && now >= m.endsAt) submitMock(m.id, true).catch(() => {});
    else if (m.submittedAt && !m.marks && !marking.has(m.id)) markMock(m.id).catch(() => {});
  }
}

export const percent = (m: MockExam) => (m.total ? Math.round(((m.score ?? 0) / m.total) * 100) : 0);

/** A rough guide to the UK degree classification the score would be at. */
export function grade(pct: number) {
  if (pct >= 70) return 'About First-class level';
  if (pct >= 60) return 'About 2:1 level';
  if (pct >= 50) return 'About 2:2 level';
  if (pct >= 40) return 'About Third-class level';
  return 'Below a pass for now';
}

export type MockStatus = 'new' | 'running' | 'marking' | 'done';
export function mockStatus(m: MockExam): MockStatus {
  if (m.marks) return 'done';
  if (m.submittedAt) return 'marking';
  if (m.startedAt) return 'running';
  return 'new';
}
