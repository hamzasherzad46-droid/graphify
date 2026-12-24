/**
 * The focus timer (Pomodoro): focus for a set time, then a short break, and a longer break after
 * every fourth round. Everything is worked out from clock times, so it keeps going with the app
 * closed and catches up when it's opened again. Each focus round is logged when it ends, or when
 * it's ended early (if at least a minute was done).
 */
import { useSyncExternalStore } from 'react';
import type { AppState, FocusSession, FocusTimer } from '@/data/types';
import { actions, getState, saveNow } from '@/store';
import { uid } from '@/lib/id';
import { playAddSound } from '@/lib/sound';
import { showToast } from '@/lib/toast';
import { isSameDay, startOfDay, addDays } from '@/lib/date';

export const LENGTHS = [
  { label: '25 min', focus: 25, short: 5, long: 15 },
  { label: '50 min', focus: 50, short: 10, long: 20 },
  { label: '15 min', focus: 15, short: 3, long: 10 },
] as const;
export type LengthLabel = (typeof LENGTHS)[number]['label'];
export const ROUNDS = 4;
const MIN = 60_000;

const save = (t: FocusTimer | undefined) => {
  actions.setTimer(t);
  // Straight away: the timer has to survive the app being closed a moment later.
  saveNow();
};

/** How long the current focus round has really been going, without pauses (ms). */
export function focusedMs(t: FocusTimer, at = Date.now()) {
  if (t.phase !== 'focus') return 0;
  const end = Math.min(t.pausedAt ?? at, t.endsAt);
  return Math.max(0, end - t.roundStart - t.pausedMs);
}

/** Time left in the current phase (ms). */
export function leftMs(t: FocusTimer, at = Date.now()) {
  if (t.phase === 'ready') return 0;
  return Math.max(0, t.pausedLeft ?? t.endsAt - at);
}

export const phaseLength = (t: FocusTimer) => (t.phase === 'focus' ? t.focusMin : t.phase === 'long' ? t.longBreakMin : t.phase === 'short' ? t.breakMin : t.focusMin) * MIN;

export function clock(ms: number) {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

function log(t: FocusTimer, endedAt: number, completed: boolean) {
  const minutes = completed ? t.focusMin : Math.floor(focusedMs(t, endedAt) / MIN);
  if (minutes < 1) return 0;
  const f: FocusSession = {
    id: uid('focus'),
    startedAt: new Date(t.roundStart).toISOString(),
    endedAt: new Date(endedAt).toISOString(),
    minutes,
    planned: t.focusMin,
    moduleId: t.moduleId,
    ...(t.taskId ? { taskId: t.taskId } : null),
    completed,
  };
  actions.logFocus(f);
  return minutes;
}

export function startFocus(opts: { focusMin: number; breakMin: number; longBreakMin: number; moduleId?: string; taskId?: string }) {
  const now = Date.now();
  const prev = getState().timer;
  const round = prev?.phase === 'ready' ? prev.round : 1;
  save({ phase: 'focus', endsAt: now + opts.focusMin * MIN, round, focusMin: opts.focusMin, breakMin: opts.breakMin, longBreakMin: opts.longBreakMin, moduleId: opts.moduleId, taskId: opts.taskId, roundStart: now, pausedMs: 0 });
}

export function pauseTimer() {
  const t = getState().timer;
  if (!t || t.phase === 'ready' || t.pausedLeft != null) return;
  const now = Date.now();
  save({ ...t, pausedLeft: Math.max(0, t.endsAt - now), pausedAt: now });
}

export function resumeTimer() {
  const t = getState().timer;
  if (!t || t.pausedLeft == null) return;
  const now = Date.now();
  save({ ...t, endsAt: now + t.pausedLeft, pausedLeft: undefined, pausedMs: t.pausedMs + (now - (t.pausedAt ?? now)), pausedAt: undefined });
}

/** Stops the timer. A focus round ended early is logged if at least a minute was done. Returns the minutes logged. */
export function stopTimer(): number {
  const t = getState().timer;
  if (!t) return 0;
  const minutes = t.phase === 'focus' ? log(t, Date.now(), false) : 0;
  save(undefined);
  return minutes;
}

export function skipBreak() {
  const t = getState().timer;
  if (!t || (t.phase !== 'short' && t.phase !== 'long')) return;
  save({ ...t, phase: 'ready', round: t.phase === 'long' ? 1 : t.round + 1, pausedLeft: undefined, pausedAt: undefined });
}

/**
 * Moves the timer on if its phase has ended: logs a finished focus round and starts its break; a
 * finished break leaves the timer ready for the next round. Works however long the app was closed.
 */
export function advanceTimer(now = Date.now()): { ended: 'focus' | 'break'; at: number } | null {
  const t = getState().timer;
  if (!t || t.phase === 'ready' || t.pausedLeft != null || now < t.endsAt) return null;
  if (t.phase === 'focus') {
    log(t, t.endsAt, true);
    const long = t.round % ROUNDS === 0;
    const breakEnds = t.endsAt + (long ? t.longBreakMin : t.breakMin) * MIN;
    const next: FocusTimer = { ...t, phase: long ? 'long' : 'short', endsAt: breakEnds, pausedMs: 0, pausedAt: undefined };
    save(now >= breakEnds ? { ...next, phase: 'ready', round: long ? 1 : t.round + 1 } : next);
    return { ended: 'focus', at: t.endsAt };
  }
  save({ ...t, phase: 'ready', round: t.phase === 'long' ? 1 : t.round + 1 });
  return { ended: 'break', at: t.endsAt };
}

// ---------------------------------------------------------------------------------------------
// A clock that ticks every second, only while something on screen needs it.

let second = Date.now();
const listeners = new Set<() => void>();
let ticker: ReturnType<typeof setInterval> | null = null;
function subscribe(l: () => void) {
  listeners.add(l);
  if (!ticker) {
    second = Date.now();
    ticker = setInterval(() => {
      second = Date.now();
      listeners.forEach((x) => x());
    }, 1000);
  }
  return () => {
    listeners.delete(l);
    if (!listeners.size && ticker) {
      clearInterval(ticker);
      ticker = null;
    }
  };
}
export const useSecond = () => useSyncExternalStore(subscribe, () => second, () => second);

// ---------------------------------------------------------------------------------------------
// Running in the background of the app: phases end on time on any screen.

let started = false;
export function startFocusClock(onTick?: (now: number) => void) {
  if (started) return;
  started = true;
  const check = () => {
    const now = Date.now();
    const r = advanceTimer(now);
    // Only make a sound for something that has just happened, not when opening the app later.
    if (r && now - r.at < 15_000) {
      const t = getState().timer;
      playAddSound();
      if (r.ended === 'focus')
        showToast(
          t?.phase === 'ready'
            ? { title: 'Focus round done', body: 'Ready for the next one?', icon: 'checkmark-circle-outline' }
            : { title: 'Focus round done', body: `Time for a ${t?.phase === 'long' ? t.longBreakMin : t?.breakMin}-minute break.`, icon: 'cafe-outline' },
          8000,
        );
      else showToast({ title: 'Break’s over', body: `Ready for round ${t?.round ?? 1}?`, icon: 'timer-outline' }, 8000);
    }
    onTick?.(now);
  };
  check();
  setInterval(check, 1000);
}

// ---------------------------------------------------------------------------------------------
// Totals

export function focusTotals(s: AppState, now = new Date()) {
  const list = s.focus || [];
  const today = list.filter((f) => isSameDay(new Date(f.endedAt), now));
  const weekStart = addDays(startOfDay(now), -6).getTime();
  const week = list.filter((f) => new Date(f.endedAt).getTime() >= weekStart);
  return {
    todayMinutes: today.reduce((a, f) => a + f.minutes, 0),
    todaySessions: today.length,
    weekMinutes: week.reduce((a, f) => a + f.minutes, 0),
  };
}

export const hoursAndMinutes = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`);
