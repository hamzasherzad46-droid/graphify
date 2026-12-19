/**
 * The next deadline reminders, worked out from your study data: the day before and two hours
 * before each deadline you haven't handed in, the day before each exam, and your own reminders
 * when they're due. The phone apps set these on the phone; the web app asks the server to send them.
 * The made-up example semester never gets reminders. The focus timer adds one for the end of the
 * round or break that's running.
 */
import type { AppState } from '@/data/types';
import { sampleIds } from '@/store';

export interface DueReminder {
  id: string;
  at: number;
  title: string;
  body: string;
  url: string;
}

const HOUR = 3_600_000;
const AHEAD = 60 * 24 * HOUR;
export const REMINDERS_MAX = 60;

let samples: Set<string> | null = null;

export function upcomingReminders(s: AppState, now = Date.now()): DueReminder[] {
  samples ??= sampleIds();
  const made = (id: string) => !samples!.has(id);
  const moduleName = (id: string) => s.modules.find((m) => m.id === id)?.name;
  const out: DueReminder[] = [];
  const add = (r: DueReminder) => {
    if (r.at > now + 30_000 && r.at < now + AHEAD) out.push(r);
  };

  for (const a of s.assignments) {
    if (a.submitted || !made(a.id)) continue;
    const due = Date.parse(a.due);
    if (!Number.isFinite(due)) continue;
    const body = [a.title, moduleName(a.moduleId)].filter(Boolean).join(' · ');
    add({ id: `a:${a.id}:24`, at: due - 24 * HOUR, title: `${a.kind} due tomorrow`, body, url: `/assignment/${a.id}` });
    add({ id: `a:${a.id}:2`, at: due - 2 * HOUR, title: `${a.kind} due in 2 hours`, body, url: `/assignment/${a.id}` });
  }

  for (const e of s.exams) {
    if (!made(e.id)) continue;
    const at = Date.parse(e.date);
    if (!Number.isFinite(at)) continue;
    const body = [e.title, e.room].filter(Boolean).join(' · ');
    add({ id: `e:${e.id}`, at: at - 24 * HOUR, title: 'Exam tomorrow', body, url: `/exam/${e.id}` });
  }

  for (const r of s.reminders ?? []) {
    if (r.done || !r.due || !made(r.id)) continue;
    let at = Date.parse(r.due);
    if (!Number.isFinite(at)) continue;
    // A reminder for a day, not a time: 9 in the morning that day.
    if (!r.timed) {
      const d = new Date(at);
      d.setHours(9, 0, 0, 0);
      at = d.getTime();
    }
    add({ id: `r:${r.id}`, at, title: 'Reminder', body: r.text, url: '/' });
  }

  return out.sort((x, y) => x.at - y.at).slice(0, REMINDERS_MAX);
}

/** When the running focus round or break ends (nothing while paused or between rounds). */
export function timerReminders(s: AppState, now = Date.now()): DueReminder[] {
  const t = s.timer;
  if (!t || t.phase === 'ready' || t.pausedLeft != null || t.endsAt <= now + 5_000) return [];
  const focus = t.phase === 'focus';
  const long = t.round % 4 === 0;
  return [
    {
      id: 'focus:end',
      at: t.endsAt,
      title: focus ? 'Focus round done' : 'Break’s over',
      body: focus ? `Time for a ${long ? t.longBreakMin : t.breakMin}-minute break.` : `Ready for round ${t.phase === 'long' ? 1 : t.round + 1}?`,
      url: '/focus',
    },
  ];
}
