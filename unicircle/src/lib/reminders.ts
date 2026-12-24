/**
 * The next deadline reminders, worked out from your study data: the day before and two hours
 * before each deadline you haven't handed in, the day before each exam, and your own reminders
 * when they're due. The phone apps set these on the phone; the web app asks the server to send them.
 * The made-up example semester never gets reminders. The focus timer adds one for the end of the
 * round or break that's running, and classes get one shortly before each starts (the next 8 days).
 */
import type { AppState } from '@/data/types';
import { sampleIds, sessionsOn } from '@/store';
import { moneyNudges, spaced, studyNudges } from '@/lib/smart';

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
    if (!r.repeat) {
      add({ id: `r:${r.id}`, at, title: 'Reminder', body: r.text, url: '/' });
      continue;
    }
    // A repeating one: each day or week ahead, for the next 8 days (until it's ticked off, it
    // stays where it is, so the first can be in the past; those are skipped).
    const step = r.repeat === 'daily' ? 1 : 7;
    const first = new Date(at);
    for (let k = 0, n = 0; k < 400 && n < 8; k++) {
      const d = new Date(first.getFullYear(), first.getMonth(), first.getDate() + k * step, first.getHours(), first.getMinutes());
      if (d.getTime() > now + 8 * 24 * HOUR) break;
      if (d.getTime() <= now + 30_000) continue;
      const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      add({ id: `r:${r.id}:${ymd}`, at: d.getTime(), title: 'Reminder', body: r.text, url: '/' });
      n++;
    }
  }

  return out.sort((x, y) => x.at - y.at).slice(0, REMINDERS_MAX);
}

/** Study (and money) reminders for the next three weeks, clear of the others. `named` ones may say which bill it is. */
export function smartReminders(s: AppState, others: DueReminder[], want: { study: boolean; money: boolean }, named: boolean, now = Date.now()): DueReminder[] {
  samples ??= sampleIds();
  const own = <T extends { id: string }>(l: T[]) => l.filter((x) => !samples!.has(x.id));
  const at = new Date(now);
  const real = { ...s, assignments: own(s.assignments), exams: own(s.exams), decks: own(s.decks), sessions: own(s.sessions) };
  const money = { ...s.money, flows: own(s.money.flows ?? []), checks: own(s.money.checks ?? []), spends: own(s.money.spends) };
  return spaced([...(want.study ? studyNudges(real, at) : []), ...(want.money ? moneyNudges(money, at, named) : [])], others);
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

/** How long before a class its reminder comes, in minutes. */
export const CLASS_LEADS = [10, 15, 30, 60];
export const DEFAULT_CLASS_LEAD = 15;
const CLASS_DAYS = 8;
const CLASS_MAX = 40;

const leadWords = (min: number) => (min >= 60 ? `${min / 60} hour${min === 60 ? '' : 's'}` : `${min} minutes`);

/** A reminder shortly before each class in the next 8 days (weekly ones and one-off dated ones). */
export function classReminders(s: AppState, now = Date.now()): DueReminder[] {
  samples ??= sampleIds();
  const lead = CLASS_LEADS.includes(s.classLead ?? 0) ? s.classLead! : DEFAULT_CLASS_LEAD;
  const moduleName = (id: string) => s.modules.find((m) => m.id === id)?.name;
  const out: DueReminder[] = [];
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  for (let i = 0; i < CLASS_DAYS && out.length < CLASS_MAX; i++) {
    const date = new Date(day.getFullYear(), day.getMonth(), day.getDate() + i);
    for (const c of sessionsOn(s, date)) {
      if (samples.has(c.id)) continue;
      const [h, m] = c.start.split(':').map(Number);
      if (!Number.isFinite(h) || !Number.isFinite(m)) continue;
      const starts = new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m).getTime();
      const at = starts - lead * 60_000;
      if (at <= now + 30_000 || at >= now + CLASS_DAYS * 24 * HOUR) continue;
      const ymd = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      out.push({
        id: `c:${c.id}:${ymd}`,
        at,
        title: `${c.kind} in ${leadWords(lead)}`,
        body: [c.title, moduleName(c.moduleId) !== c.title ? moduleName(c.moduleId) : '', c.room].filter(Boolean).join(' · '),
        url: `/class/${c.id}`,
      });
      if (out.length >= CLASS_MAX) break;
    }
  }
  return out;
}
