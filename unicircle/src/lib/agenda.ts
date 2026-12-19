/**
 * What's on a given day, for the calendar: classes (weekly and one-off), coursework deadlines,
 * exams and reminders (repeating ones on each day they come round).
 */
import type { AppState } from '@/data/types';
import { moduleById, sessionsOn } from '@/store';
import { reminderOn } from '@/lib/repeat';
import { fmtTime, isSameDay } from '@/lib/date';

export type AgendaKind = 'class' | 'deadline' | 'exam' | 'reminder';

export interface AgendaItem {
  key: string;
  kind: AgendaKind;
  /** "09:00", or empty for something with no time. */
  time: string;
  title: string;
  sub: string;
  url: string;
  done?: boolean;
}

export type DayMarks = Record<AgendaKind, boolean>;

const ORDER: Record<AgendaKind, number> = { exam: 0, deadline: 1, class: 2, reminder: 3 };

export function agendaOn(s: AppState, day: Date): AgendaItem[] {
  const out: AgendaItem[] = [];
  for (const c of sessionsOn(s, day)) {
    out.push({ key: `c:${c.id}`, kind: 'class', time: c.start, title: c.title, sub: [`${c.start} – ${c.end}`, c.kind, c.room].filter(Boolean).join(' · '), url: `/class/${c.id}` });
  }
  for (const a of s.assignments) {
    if (!isSameDay(new Date(a.due), day)) continue;
    out.push({ key: `a:${a.id}`, kind: 'deadline', time: fmtTime(a.due), title: a.title, sub: [`${a.kind} due ${fmtTime(a.due)}`, moduleById(s, a.moduleId).name].join(' · '), url: `/assignment/${a.id}`, done: a.submitted });
  }
  for (const e of s.exams) {
    if (!isSameDay(new Date(e.date), day)) continue;
    out.push({ key: `e:${e.id}`, kind: 'exam', time: fmtTime(e.date), title: e.title, sub: [`Exam at ${fmtTime(e.date)}`, e.room].filter(Boolean).join(' · '), url: `/exam/${e.id}` });
  }
  for (const r of s.reminders || []) {
    if (!reminderOn(r, day)) continue;
    const time = r.timed && r.due ? fmtTime(r.due) : '';
    const every = r.repeat === 'daily' ? 'Every day' : r.repeat === 'weekly' ? 'Every week' : '';
    out.push({ key: `r:${r.id}`, kind: 'reminder', time, title: r.text, sub: [time ? `Reminder at ${time}` : 'Reminder', every].filter(Boolean).join(' · '), url: `/reminder?id=${r.id}`, done: !r.repeat && r.done });
  }
  // Exams and deadlines first, then the day in time order.
  return out.sort((x, y) => ORDER[x.kind] - ORDER[y.kind] || (x.time || '99').localeCompare(y.time || '99'));
}

/** Which kinds of thing are on a day (the calendar's dots). */
export function marksOn(s: AppState, day: Date): DayMarks {
  const m: DayMarks = { class: false, deadline: false, exam: false, reminder: false };
  for (const it of agendaOn(s, day)) m[it.kind] = true;
  return m;
}
