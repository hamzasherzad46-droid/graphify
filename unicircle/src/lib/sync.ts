/**
 * Backup and sync of study data with the UniCircle server (chat-worker/src/sync.js).
 *
 * Nothing has to remember to "mark" a change: each sync compares every study item with a
 * fingerprint of how it was when last synced, sends what's new, changed or gone, then fetches what
 * changed on other phones. The latest change wins. On a phone's first sync with an account (a new
 * phone, or after signing in), the backup is fetched first, so nothing is lost.
 *
 * Backed up: modules, timetable, assignments, lectures (not the audio), flashcards, quizzes, exams,
 * reminders, focus sessions, mock exam results, the study streak, holidays and study settings. Not backed up: Money, photos,
 * recordings and messages (messages are already on the server).
 */
import { useSyncExternalStore } from 'react';
import { AppState as RNAppState, Platform } from 'react-native';
import type { AppState, BackupState, StudyPrefs, TermBreak } from '@/data/types';
import { getState, sampleIds, saveNow, setState, subscribeStore } from '@/store';
import { ApiError, serverCall, socialAvailable } from '@/lib/social';
import { showToast } from '@/lib/toast';

type Item = { id: string } & Record<string, unknown>;
type ListKind = 'modules' | 'sessions' | 'assignments' | 'lectures' | 'decks' | 'quizzes' | 'exams' | 'reminders';
const LISTS: ListKind[] = ['modules', 'sessions', 'assignments', 'lectures', 'decks', 'quizzes', 'exams', 'reminders'];
/** Lists added later (focus sessions, mock exams) are backed up when the app has them. */
const OPTIONAL = ['focus', 'mocks'] as const;
const CHUNK = 900_000;

type Change = { kind: string; id: string; t: number; deleted?: boolean; data?: Item };
type Pulled = { kind: string; id: string; t: number; deleted: boolean; data?: Item };

/** JSON with keys in order, so the same item always gives the same fingerprint. */
function stable(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  return `{${Object.keys(v as object)
    .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
    .join(',')}}`;
}
/** A short fingerprint (FNV-1a, two rounds) of an item. */
function fingerprint(v: unknown): string {
  const s = stable(v);
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36);
}

/** What's sent for an item: a recording stays on the phone it was made on. */
function prepare(kind: string, item: Item): Item {
  if (kind === 'lectures') {
    const { audioUri: _audio, ...rest } = item;
    return rest as Item;
  }
  return item;
}

function lists(s: AppState): Record<string, Item[]> {
  const out: Record<string, Item[]> = {};
  for (const k of LISTS) out[k] = (s[k] as unknown as Item[]) || [];
  for (const k of OPTIONAL) {
    const v = (s as unknown as Record<string, unknown>)[k];
    if (Array.isArray(v)) out[k] = v as Item[];
  }
  return out;
}

function collect(s: AppState) {
  const skip = sampleIds();
  const local = new Map<string, { kind: string; id: string; data: Item; hash: string }>();
  for (const [kind, list] of Object.entries(lists(s)))
    for (const item of list) {
      if (!item?.id || skip.has(item.id)) continue;
      const data = prepare(kind, item);
      local.set(`${kind}:${item.id}`, { kind, id: item.id, data, hash: fingerprint(data) });
    }
  if (s.lastStudyDay || s.breaks?.length || s.studyPrefs) {
    const data = { id: 'study', studyStreak: s.studyStreak, lastStudyDay: s.lastStudyDay, breaks: s.breaks?.length ? s.breaks : undefined, studyPrefs: s.studyPrefs };
    local.set('meta:study', { kind: 'meta', id: 'study', data, hash: fingerprint(data) });
  }
  return local;
}

/** Puts items from the backup into the app. Items changed here since the last sync are kept (they're sent next). */
function apply(items: Pulled[], meta: BackupState, serverWins: boolean) {
  if (!items.length) return 0;
  const local = collect(getState());
  const take = items.filter((it) => {
    const key = `${it.kind}:${it.id}`;
    const mine = local.get(key);
    if (it.deleted) return !!mine && (serverWins || mine.hash === meta.hashes[key]);
    if (mine && mine.hash === fingerprint(it.data)) return false;
    return serverWins || !mine || mine.hash === meta.hashes[key];
  });
  if (take.length)
    setState((s) => {
      const next = { ...s } as AppState & Record<string, unknown>;
      for (const it of take) {
        if (it.kind === 'meta') {
          if (!it.deleted && it.data) {
            next.studyStreak = Number(it.data.studyStreak) || 0;
            next.lastStudyDay = String(it.data.lastStudyDay || '') || undefined;
            next.breaks = Array.isArray(it.data.breaks) ? (it.data.breaks as TermBreak[]) : undefined;
            next.studyPrefs = (it.data.studyPrefs as StudyPrefs | undefined) ?? undefined;
          }
          continue;
        }
        const list = ((next[it.kind] as Item[] | undefined) || []).slice();
        const i = list.findIndex((x) => x.id === it.id);
        if (it.deleted) {
          if (i >= 0) list.splice(i, 1);
        } else if (it.data) {
          // A recording made on this phone stays attached to its lecture.
          const keepAudio = it.kind === 'lectures' && i >= 0 && list[i].audioUri ? { audioUri: list[i].audioUri } : {};
          if (i >= 0) list[i] = { ...it.data, ...keepAudio };
          else list.unshift(it.data);
        }
        next[it.kind] = list;
      }
      return next;
    });
  for (const it of items) {
    const key = `${it.kind}:${it.id}`;
    if (it.deleted) delete meta.hashes[key];
    else meta.hashes[key] = fingerprint(it.data);
  }
  return take.length;
}

async function pullAll(meta: BackupState, serverWins: boolean) {
  let got = 0;
  for (let guard = 0; guard < 200; guard++) {
    const r = await serverCall<{ rev: number; items: Pulled[]; more: boolean }>('/api/sync/pull', 'POST', { since: meta.rev });
    got += apply(r.items, meta, serverWins);
    meta.rev = r.rev;
    if (!r.more) break;
  }
  return got;
}

async function push(meta: BackupState) {
  const local = collect(getState());
  const t = Date.now();
  const changes: Change[] = [];
  for (const [key, it] of local) if (meta.hashes[key] !== it.hash) changes.push({ kind: it.kind, id: it.id, t, data: it.data });
  for (const key of Object.keys(meta.hashes))
    if (!local.has(key)) {
      const [kind, ...rest] = key.split(':');
      changes.push({ kind, id: rest.join(':'), t, deleted: true });
    }
  // In parts small enough for one request each.
  let part: Change[] = [];
  let size = 0;
  const send = async () => {
    if (!part.length) return;
    const r = await serverCall<{ applied: { kind: string; id: string }[] }>('/api/sync/push', 'POST', { changes: part });
    const done = new Set(r.applied.map((a) => `${a.kind}:${a.id}`));
    for (const c of part) {
      const key = `${c.kind}:${c.id}`;
      if (!done.has(key)) continue;
      if (c.deleted) delete meta.hashes[key];
      else meta.hashes[key] = local.get(key)!.hash;
    }
    part = [];
    size = 0;
  };
  for (const c of changes) {
    const n = c.data ? stable(c.data).length + 100 : 100;
    if (size + n > CHUNK) await send();
    part.push(c);
    size += n;
  }
  await send();
  return changes.length;
}

// ---------------------------------------------------------------------------------------------

let running: Promise<SyncResult> | null = null;
let busy = false;
const watchers = new Set<() => void>();
const setBusy = (b: boolean) => {
  busy = b;
  watchers.forEach((w) => w());
};
/** True while a backup is running. */
export function useBackupBusy() {
  return useSyncExternalStore(
    (l) => {
      watchers.add(l);
      return () => watchers.delete(l);
    },
    () => busy,
    () => busy,
  );
}

export type SyncResult = { ok: boolean; pushed?: number; pulled?: number; restored?: boolean; skipped?: 'off' | 'account' | 'verify'; error?: string };

/** Whether this phone can back up now, and if not, why. */
export function backupBlocker(s: AppState = getState()): SyncResult['skipped'] | null {
  if (!socialAvailable) return 'off';
  if (!s.account) return 'account';
  if (s.account.codesOn && !s.account.verified) return 'verify';
  return null;
}

/** Backs up now and fetches changes from other phones. Safe to call often: runs one at a time. */
export function syncNow(): Promise<SyncResult> {
  running ??= run().finally(() => {
    running = null;
    setBusy(false);
  });
  return running;
}

async function run(): Promise<SyncResult> {
  const s = getState();
  const blocked = backupBlocker(s);
  if (blocked) return { ok: false, skipped: blocked };
  setBusy(true);
  const uid = s.account!.id;
  const first = s.backup?.uid !== uid;
  const meta: BackupState = first ? { uid, rev: 0, hashes: {} } : { ...s.backup!, hashes: { ...s.backup!.hashes } };
  try {
    // A phone new to this account gets the backup first.
    const restored = first ? await pullAll(meta, true) : 0;
    const pushed = await push(meta);
    const pulled = restored + (await pullAll(meta, false));
    if (getState().account?.id !== uid) return { ok: false, error: 'signed-in-elsewhere' };
    setState((x) => ({ ...x, backup: { ...meta, at: new Date().toISOString(), error: undefined, items: Object.keys(meta.hashes).length } }));
    await saveNow();
    return { ok: true, pushed, pulled, restored: first && restored > 0 };
  } catch (e) {
    const error = e instanceof ApiError ? (e.code === 'offline' ? 'You’re offline.' : e.message) : 'Something went wrong.';
    // Keep what was synced before the problem, so the next try carries on from there.
    if (getState().account?.id === uid) setState((x) => ({ ...x, backup: { ...meta, at: x.backup?.uid === uid ? x.backup.at : undefined, error } }));
    return { ok: false, error };
  }
}

/** Starts automatic backups: soon after opening, a little after each change, and on returning to the app. */
let started = false;
export function startBackup() {
  if (started || !socialAvailable) return;
  started = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const soon = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(async () => {
      timer = null;
      const r = await syncNow();
      if (r.restored) showToast({ title: 'Your study data is back', body: 'Lectures, flashcards and plans from your backup are on this phone.', icon: 'cloud-done-outline' });
    }, ms);
  };
  let last = getState();
  subscribeStore(() => {
    const s = getState();
    const prev = last;
    last = s;
    // Signed in to an account, or confirmed the email: back up (or restore) straight away.
    if (s.account?.id !== prev.account?.id || (!!s.account?.verified && !prev.account?.verified)) return soon(500);
    if (LISTS.some((k) => s[k] !== prev[k]) || OPTIONAL.some((k) => (s as unknown as Record<string, unknown>)[k] !== (prev as unknown as Record<string, unknown>)[k])) soon(8000);
  });
  soon(3000);
  const wake = () => soon(1000);
  if (Platform.OS === 'web' && typeof document !== 'undefined') document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && wake());
  else RNAppState.addEventListener('change', (st) => st === 'active' && wake());
}
