/**
 * Keeps the university timetable in step with its calendar link: synced when the student adds the
 * link, then again every few hours when the app is opened. Classes keep their place (and any
 * module the student moved them to) from one sync to the next; classes the student deleted stay
 * deleted. The phone apps fetch the link themselves. A browser isn't allowed to, so the web app
 * asks our server to fetch it, which hands the calendar straight back and keeps nothing.
 */
import { AppState as RNAppState, Platform } from 'react-native';
import type { ClassSession } from '@/data/types';
import { actions, getState, saveNow, setState } from '@/store';
import { ApiError, serverCall } from '@/lib/social';
import { showToast } from '@/lib/toast';
import { calendarKey, parseIcs } from './ics';

const EVERY = 6 * 3_600_000;
const AFTER_ERROR = 3_600_000;

export class CalendarError extends Error {}

export interface CalendarResult {
  added: number;
  removed: number;
  changed: number;
  total: number;
}

/** A link worth syncing again (not a pasted file). */
export const isLink = (url?: string) => !!url && /^(https?|webcals?):\/\//i.test(url.trim());

async function download(url: string): Promise<string> {
  const link = url.trim();
  if (Platform.OS === 'web') {
    try {
      return (await serverCall<{ text: string }>('/api/calendar/fetch', 'POST', { url: link })).text;
    } catch (e) {
      throw new CalendarError(e instanceof ApiError ? e.message : 'Couldn’t reach that calendar. Check your connection and try again.');
    }
  }
  let res: Response;
  try {
    res = await fetch(link.replace(/^webcals?:\/\//i, 'https://'), { headers: { Accept: 'text/calendar' } });
  } catch {
    throw new CalendarError('Couldn’t reach that calendar. Check your connection and try again.');
  }
  if ([401, 403, 404, 410].includes(res.status)) throw new CalendarError('Your university says that link no longer works. Copy a fresh link from your timetable page.');
  if (!res.ok) throw new CalendarError('Your university’s calendar didn’t answer. Try again later.');
  const text = await res.text();
  if (!/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text)) throw new CalendarError('That link isn’t a calendar. Use the iCal or ICS link from your timetable page.');
  return text;
}

/**
 * Merges a fresh copy of the feed into the timetable. Classes already there keep their id and, if
 * the student moved one to a module, that module; ones gone from the feed go; deleted ones stay out.
 */
export function mergeCalendar(existing: ClassSession[], incoming: ClassSession[], hidden: string[] = []): CalendarResult & { sessions: ClassSession[] } {
  const old = existing.filter((x) => x.source === 'calendar');
  const byKey = new Map<string, ClassSession>();
  for (const o of old) if (!byKey.has(calendarKey(o))) byKey.set(calendarKey(o), o);
  const skip = new Set(hidden);
  const kept = new Set<string>();
  let changed = 0;
  const merged: ClassSession[] = [];
  for (const n of incoming) {
    const k = calendarKey(n);
    if (skip.has(k)) continue;
    const o = byKey.get(k);
    if (o && !kept.has(o.id)) {
      kept.add(o.id);
      if (o.end !== n.end || o.room !== n.room || o.kind !== n.kind) changed++;
      merged.push({ ...n, id: o.id, moduleId: o.moduleId !== 'mod_other' ? o.moduleId : n.moduleId });
    } else merged.push(n);
  }
  return {
    sessions: [...existing.filter((x) => x.source !== 'calendar'), ...merged],
    added: merged.filter((m) => !kept.has(m.id)).length,
    removed: old.length - kept.size,
    changed,
    total: merged.length,
  };
}

let busy: Promise<CalendarResult> | null = null;

/** Syncs from a link (or a pasted .ics file). Throws CalendarError with words to show. */
export function syncCalendar(opts: { url?: string; text?: string } = {}): Promise<CalendarResult> {
  if (busy && !opts.text && !opts.url) return busy;
  const run = (async () => {
    const url = (opts.url ?? getState().calendarUrl ?? '').trim();
    try {
      const text = opts.text?.trim() || (isLink(url) ? await download(url) : '');
      if (!text) throw new CalendarError('Add your calendar link, or paste the .ics contents.');
      const { sessions, unknownCodes } = parseIcs(text, getState().modules);
      if (!sessions.length) throw new CalendarError('No classes found in that calendar.');
      const known = new Set(getState().modules.map((m) => m.code.replace(/\s/g, '')));
      unknownCodes.filter((c) => !known.has(c)).forEach((c) => actions.addModule(c, c));
      const mods = getState().modules;
      const fixed = sessions.map((x) => {
        if (x.moduleId !== 'mod_other') return x;
        const m = mods.find((mm) => mm.code && x.title.includes(mm.code));
        return m ? { ...x, moduleId: m.id } : x;
      });
      const s = getState();
      const r = mergeCalendar(s.sessions, fixed, s.calendarHidden);
      setState((x) => ({
        ...x,
        sessions: r.sessions,
        calendarUrl: opts.text ? 'pasted' : url,
        calendarSync: { at: new Date().toISOString(), added: r.added, removed: r.removed, changed: r.changed },
      }));
      saveNow();
      return { added: r.added, removed: r.removed, changed: r.changed, total: r.total };
    } catch (e) {
      const message = e instanceof CalendarError ? e.message : 'Couldn’t read that calendar. Check the link is your iCal/ICS feed.';
      // Only the saved link's problems are shown on the Plan tab; a new link that fails is just reported back.
      if (!opts.text && url === (getState().calendarUrl || '').trim())
        setState((x) => ({ ...x, calendarSync: { ...x.calendarSync, error: message, errorAt: new Date().toISOString() } }));
      throw new CalendarError(message);
    }
  })();
  if (!opts.text) {
    busy = run;
    run.finally(() => (busy = null)).catch(() => {});
  }
  return run;
}

/** Stops syncing. Classes it added are kept unless asked to remove them. */
export function stopCalendarSync(removeClasses: boolean) {
  setState((x) => ({
    ...x,
    calendarUrl: undefined,
    calendarSync: undefined,
    // Kept classes remember which ones were deleted, so linking again later doesn't bring them back.
    calendarHidden: removeClasses ? undefined : x.calendarHidden,
    // Kept classes stay marked as from the calendar, so linking it again later doesn't make copies.
    sessions: removeClasses ? x.sessions.filter((c) => c.source !== 'calendar') : x.sessions,
  }));
  saveNow();
}

/** What changed, in a few words ("2 new classes, 1 moved"), or null when nothing did. */
export function changeWords(r: Pick<CalendarResult, 'added' | 'removed' | 'changed'>): string | null {
  const parts = [
    r.added ? `${r.added} new class${r.added === 1 ? '' : 'es'}` : '',
    r.changed ? `${r.changed} changed` : '',
    r.removed ? `${r.removed} removed` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

/** A sync is due: a link, and the last sync (or failed try) long enough ago. */
export function syncDue(now = Date.now()) {
  const s = getState();
  if (!isLink(s.calendarUrl)) return false;
  const at = Date.parse(s.calendarSync?.at || '') || 0;
  const errorAt = Date.parse(s.calendarSync?.errorAt || '') || 0;
  return now - at > EVERY && now - errorAt > AFTER_ERROR;
}

let started = false;
export function startCalendarSync() {
  if (started) return;
  started = true;
  const check = () => {
    if (!syncDue()) return;
    syncCalendar()
      .then((r) => {
        const words = changeWords(r);
        if (words) showToast({ title: 'Timetable updated', body: `From your university: ${words}.`, icon: 'sync-outline', quiet: true }, 6000);
      })
      .catch(() => {
        // Shown on the Plan tab; tried again in an hour.
      });
  };
  setTimeout(check, 4000);
  if (Platform.OS === 'web' && typeof document !== 'undefined') document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
  else RNAppState.addEventListener('change', (st) => st === 'active' && check());
}
