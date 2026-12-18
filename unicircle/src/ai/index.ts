/**
 * UniCircle AI client.
 *
 * Talks to the UniCircle server (see /server), which calls Claude. API keys never ship in the app.
 * If no server is configured, or a request fails, the on-device engine in ./local is used so every
 * feature keeps working.
 */
import type { Assignment, Exam, Flashcard, LectureSummary, QuizQuestion, RevisionTask } from '@/data/types';
import * as local from './local';

const API_URL = process.env.EXPO_PUBLIC_UNICIRCLE_API_URL?.replace(/\/$/, '');

export const aiMode: 'cloud' | 'device' = API_URL ? 'cloud' : 'device';

/**
 * Words for the study tools that stay honest about what's running. Only the cloud server is AI;
 * the on-device engine picks sentences from the student's own notes, so it isn't called AI.
 */
const cloud = aiMode === 'cloud';
export const AI_WORDS = {
  assistant: cloud ? 'UniCircle AI' : 'Ask your notes',
  ask: cloud ? 'Ask AI' : 'Ask your notes',
  askLecture: cloud ? 'Ask AI about this lecture' : 'Ask about this lecture',
  examPractice: cloud ? 'Practise an exam question with AI' : 'Practise an exam question',
  guidance: cloud ? 'AI guidance' : 'Suggested plan',
  footer: cloud ? 'AI by UniCircle Cloud' : 'Study tools run on your phone · works offline',
  summaryTag: (by?: string) => (by === 'cloud' ? 'Summarised by UniCircle AI' : 'Key points picked from your notes'),
};

async function post<T>(path: string, body: unknown, timeoutMs = 90_000): Promise<T> {
  if (!API_URL) throw new Error('no-server');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`AI server ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function withFallback<T>(cloud: () => Promise<T>, device: () => T): Promise<T> {
  if (!API_URL) {
    // Small delay so on-device results feel considered rather than jarring.
    await new Promise((r) => setTimeout(r, 450));
    return device();
  }
  try {
    return await cloud();
  } catch (e) {
    console.warn('[ai] falling back to on-device engine:', e);
    return device();
  }
}

export const ai = {
  summarise: (transcript: string, title: string) =>
    withFallback<LectureSummary>(
      async () => ({ ...(await post<Omit<LectureSummary, 'generatedBy'>>('/ai/summarise', { transcript, title })), generatedBy: 'cloud' }),
      () => local.summarise(transcript),
    ),

  flashcards: (text: string) =>
    withFallback<Omit<Flashcard, 'id'>[]>(
      async () => {
        const { cards } = await post<{ cards: { front: string; back: string }[] }>('/ai/flashcards', { text });
        const now = new Date().toISOString();
        return cards.map((c) => ({ ...c, box: 0, due: now }));
      },
      () => local.flashcards(text),
    ),

  quiz: (text: string) =>
    withFallback<Omit<QuizQuestion, 'id'>[]>(
      async () => (await post<{ questions: Omit<QuizQuestion, 'id'>[] }>('/ai/quiz', { text })).questions,
      () => local.quiz(text),
    ),

  ask: (question: string, history: { role: 'user' | 'assistant'; text: string }[], material: { title: string; text: string }[], profile: { course: string; level: string }) =>
    withFallback<{ text: string; sources: string[] }>(
      () => post('/ai/ask', { question, history: history.slice(-10), material, profile }),
      () => local.answer(question, material),
    ),

  assignment: (a: Assignment, moduleName: string) =>
    withFallback<ReturnType<typeof local.assignmentGuidance>>(
      () => post('/ai/assignment', { assignment: a, moduleName, today: new Date().toISOString() }),
      () => local.assignmentGuidance(a),
    ),

  revisionPlan: (exam: Exam) =>
    withFallback<Omit<RevisionTask, 'id'>[]>(
      async () => (await post<{ tasks: Omit<RevisionTask, 'id'>[] }>('/ai/revision-plan', { exam, today: new Date().toISOString() })).tasks,
      () => local.revisionPlan(exam),
    ),

  /** Speech-to-text runs on the server (it needs a speech model). Returns null when unavailable. */
  transcribe: async (audioUri: string): Promise<string | null> => {
    if (!API_URL) return null;
    try {
      const form = new FormData();
      form.append('audio', { uri: audioUri, name: 'lecture.m4a', type: 'audio/m4a' } as unknown as Blob);
      const res = await fetch(`${API_URL}/ai/transcribe`, { method: 'POST', body: form });
      if (!res.ok) return null;
      return ((await res.json()) as { transcript: string }).transcript;
    } catch {
      return null;
    }
  },
};
