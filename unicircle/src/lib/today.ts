/**
 * What the Today screen shows: the day's priorities, deadlines and reminders.
 * Everything is worked out from the student's real data, so ticking a priority off does the real
 * thing (a coursework step, a revision session) rather than ticking a copy.
 */
import { router } from 'expo-router';
import type { AppState, ClassSession, Reminder } from '@/data/types';
import { actions, dayKey, dueCards, examReadiness, assignmentProgress, moduleById, sessionsOn } from '@/store';
import { addDays, DAY_NAMES, daysUntil, fmtTime, isSameDay, minutesOf, startOfDay, weekday } from '@/lib/date';

export interface Priority {
  key: string;
  /** A short coloured line above the title: why it matters today. */
  eyebrow: string;
  tone: 'danger' | 'warning' | 'blue' | 'lavender' | 'muted';
  title: string;
  subtitle?: string;
  done: boolean;
  /** Ticks it off for real. Missing when it can only be done by doing it (e.g. reviewing cards). */
  toggle?: () => void;
  open: () => void;
  /** Lower comes first. */
  rank: number;
}

const due = (n: number) => (n < 0 ? `Overdue by ${-n} ${n === -1 ? 'day' : 'days'}` : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `Due in ${n} days`);

export function priorities(s: AppState, now: Date): Priority[] {
  const out: Priority[] = [];
  const today = dayKey(now);
  const ticked = s.ticks?.day === today ? s.ticks.keys : [];
  const mins = now.getHours() * 60 + now.getMinutes();

  // 1. Notes from today's classes that have finished, while they're fresh.
  for (const c of sessionsOn(s, now)) {
    if (minutesOf(c.end) > mins) continue;
    if (c.kind !== 'Lecture' && c.kind !== 'Seminar' && c.kind !== 'Workshop') continue;
    const key = `notes:${c.id}:${today}`;
    const saved = s.lectures.some((l) => l.moduleId === c.moduleId && isSameDay(new Date(l.date), now));
    out.push({
      key,
      eyebrow: `Finished at ${c.end}`,
      tone: 'blue',
      title: saved ? `Notes saved for ${c.title}` : `Add your notes from ${c.title}`,
      subtitle: saved ? 'Summary, flashcards and quiz made' : 'You’ll get a summary, flashcards and a quiz',
      done: saved,
      open: () => router.push({ pathname: '/record', params: { moduleId: c.moduleId, title: c.title } }),
      rank: 1,
    });
  }

  // 2. The next step of each piece of coursework due in the next fortnight (or overdue).
  const active = s.assignments.filter((a) => !a.submitted && daysUntil(a.due, now) <= 14).sort((a, b) => a.due.localeCompare(b.due));
  let shown = 0;
  for (const a of active) {
    const n = daysUntil(a.due, now);
    // Steps ticked off here today stay listed, ticked, until tomorrow.
    for (const m of a.milestones) {
      const key = `ms:${a.id}:${m.id}`;
      if (m.done && ticked.includes(key)) {
        out.push({
          key,
          eyebrow: `${due(n)} · ${a.kind}`,
          tone: 'muted',
          title: m.title,
          subtitle: a.title,
          done: true,
          toggle: () => {
            actions.toggleMilestone(a.id, m.id);
            actions.tick(key, false);
          },
          open: () => router.push(`/assignment/${a.id}`),
          rank: 2,
        });
      }
    }
    const step = a.milestones.find((m) => !m.done);
    if (!step || shown >= 2) continue;
    shown++;
    const key = `ms:${a.id}:${step.id}`;
    out.push({
      key,
      eyebrow: `${due(n)} · ${a.kind}`,
      tone: n <= 2 ? 'danger' : n <= 7 ? 'warning' : 'muted',
      title: step.title,
      subtitle: a.title,
      done: false,
      toggle: () => {
        actions.toggleMilestone(a.id, step.id);
        actions.tick(key, true);
      },
      open: () => router.push(`/assignment/${a.id}`),
      rank: n < 0 ? 0 : n <= 3 ? 2 : 5,
    });
  }

  // 3. Flashcards due today.
  const decks = s.decks.filter((d) => dueCards(d) > 0).sort((a, b) => dueCards(b) - dueCards(a));
  const cards = decks.reduce((t, d) => t + dueCards(d), 0);
  if (cards > 0) {
    out.push({
      key: `cards:${today}`,
      eyebrow: 'Spaced repetition',
      tone: 'lavender',
      title: `Review ${cards} ${cards === 1 ? 'flashcard' : 'flashcards'}`,
      subtitle: decks.length === 1 ? decks[0].title : `${decks[0].title} and ${decks.length - 1} more`,
      done: false,
      open: () => router.push(`/deck/${decks[0].id}`),
      rank: 3,
    });
  } else if (s.decks.some((d) => d.reviewedAt && isSameDay(new Date(d.reviewedAt), now))) {
    out.push({ key: `cards:${today}`, eyebrow: 'Spaced repetition', tone: 'muted', title: 'Flashcards reviewed', subtitle: 'Nothing else due today', done: true, open: () => router.push('/study'), rank: 3 });
  }

  // 4. Today's revision sessions from each exam plan.
  for (const e of s.exams) {
    const left = daysUntil(e.date, now);
    if (left < 0) continue;
    for (const t of e.plan.filter((x) => isSameDay(new Date(x.date), now))) {
      out.push({
        key: `rev:${e.id}:${t.id}`,
        eyebrow: `Exam in ${left} ${left === 1 ? 'day' : 'days'} · ${examReadiness(e)}% ready`,
        tone: 'lavender',
        title: e.topics.find((x) => x.id === t.topicId)?.name || 'Revision',
        subtitle: t.task,
        done: t.done,
        toggle: () => actions.toggleRevisionTask(e.id, t.id),
        open: () => router.push(`/exam/${e.id}`),
        rank: 4,
      });
    }
  }

  // 5. A quiz waiting on a lecture whose flashcards are done.
  const quiz = s.quizzes.find((q) => {
    const d = s.decks.find((x) => x.lectureId && x.lectureId === q.lectureId);
    return d?.reviewedAt && (!q.attempts.length || isSameDay(new Date(q.attempts[q.attempts.length - 1].date), now)) && q.questions.length;
  });
  if (quiz) {
    const took = quiz.attempts.some((a) => isSameDay(new Date(a.date), now));
    out.push({
      key: `quiz:${quiz.id}`,
      eyebrow: 'Last step of the study path',
      tone: took ? 'muted' : 'blue',
      title: took ? `Quiz done: ${quiz.title}` : `Take the quiz: ${quiz.title}`,
      subtitle: `${quiz.questions.length} questions · ${moduleById(s, quiz.moduleId).name}`,
      done: took,
      open: () => router.push(`/quiz/${quiz.id}`),
      rank: 6,
    });
  }

  const todo = out.filter((p) => !p.done).sort((a, b) => a.rank - b.rank).slice(0, 6);
  const done = out.filter((p) => p.done);
  return [...todo, ...done];
}

export interface Deadline {
  id: string;
  kind: 'Due' | 'Exam';
  at: string;
  title: string;
  moduleName: string;
  color: string;
  /** 0–1: coursework steps done, or exam readiness. */
  progress: number;
  go: string;
}

export function deadlines(s: AppState, now: Date, days = 21): Deadline[] {
  const list: Deadline[] = [
    ...s.assignments
      .filter((a) => !a.submitted && daysUntil(a.due, now) <= days)
      .map((a) => ({ id: a.id, kind: 'Due' as const, at: a.due, title: a.title, moduleName: moduleById(s, a.moduleId).name, color: moduleById(s, a.moduleId).color, progress: assignmentProgress(a), go: `/assignment/${a.id}` })),
    ...s.exams
      .filter((e) => daysUntil(e.date, now) >= 0 && daysUntil(e.date, now) <= days + 14)
      .map((e) => ({ id: e.id, kind: 'Exam' as const, at: e.date, title: e.title, moduleName: moduleById(s, e.moduleId).name, color: moduleById(s, e.moduleId).color, progress: examReadiness(e) / 100, go: `/exam/${e.id}` })),
  ];
  return list.sort((a, b) => a.at.localeCompare(b.at));
}

/** "Due today at 12:00", "Exam in 24 days", "Overdue by 2 days". */
export function deadlineLabel(d: Deadline, now: Date): string {
  const n = daysUntil(d.at, now);
  if (d.kind === 'Exam') return n === 0 ? `Exam today at ${fmtTime(d.at)}` : n === 1 ? `Exam tomorrow at ${fmtTime(d.at)}` : `Exam in ${n} days`;
  if (n <= 1 && n >= 0) return `${due(n)} at ${fmtTime(d.at)}`;
  return due(n);
}

/** The class on now or next, looking up to a week ahead. */
export function nextClass(s: AppState, now: Date): { c: ClassSession; inDays: number; live: boolean } | undefined {
  const mins = now.getHours() * 60 + now.getMinutes();
  for (let k = 0; k < 7; k++) {
    const c = sessionsOn(s, addDays(now, k)).find((x) => k > 0 || minutesOf(x.end) > mins);
    if (c) return { c, inDays: k, live: k === 0 && minutesOf(c.start) <= mins };
  }
  return undefined;
}

export const dayName = (inDays: number, now: Date) => (inDays === 0 ? 'Today' : inDays === 1 ? 'Tomorrow' : DAY_NAMES[weekday(addDays(now, inDays))]);

// Reminders

export type ReminderWhen = { label: string; overdue: boolean; order: number };

/** When a reminder is for, in words, and where it sorts: overdue, today (by time), no date, later. */
export function reminderWhen(r: Reminder, now: Date): ReminderWhen {
  if (!r.due) return { label: 'No date', overdue: false, order: 2e12 };
  const d = new Date(r.due);
  const n = daysUntil(r.due, now);
  const late = !r.done && (n < 0 || (n === 0 && !!r.timed && d.getTime() < now.getTime()));
  const time = r.timed ? ` at ${fmtTime(d)}` : '';
  const day = n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n < 0 ? `${-n} days ago` : n < 7 ? DAY_NAMES[weekday(d)] : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const base = startOfDay(d).getTime() + (r.timed ? d.getHours() * 3600e3 + d.getMinutes() * 60e3 : 23.99 * 3600e3);
  const every = r.repeat === 'daily' ? ' · Every day' : r.repeat === 'weekly' ? ' · Every week' : '';
  return { label: `${late ? 'Overdue · ' : ''}${day}${time}${every}`, overdue: late, order: n <= 0 ? base : 3e12 + base };
}

/** Reminders for the Today screen: anything overdue, today's, undated, the next two days, and ones ticked off today. */
export function todaysReminders(s: AppState, now: Date, all = false): { list: Reminder[]; later: number } {
  const rs = s.reminders || [];
  const open = rs.filter((r) => !r.done);
  const soon = (r: Reminder) => !r.due || daysUntil(r.due, now) <= 2;
  const list = [...(all ? open : open.filter(soon))].sort((a, b) => reminderWhen(a, now).order - reminderWhen(b, now).order);
  const doneToday = rs.filter((r) => r.done && r.doneAt && isSameDay(new Date(r.doneAt), now));
  return { list: [...list, ...doneToday], later: all ? 0 : open.filter((r) => !soon(r)).length };
}

/** A due date for a reminder: a day from today, optionally at a time ("HH:MM"). */
export function reminderDue(inDays: number, time?: string): string {
  const d = addDays(startOfDay(new Date()), inDays);
  if (time) {
    const [h, m] = time.split(':').map(Number);
    d.setHours(h, m, 0, 0);
  }
  return d.toISOString();
}
