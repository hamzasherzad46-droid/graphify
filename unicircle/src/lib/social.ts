/**
 * The live connection to the UniCircle chat server (EXPO_PUBLIC_UNICIRCLE_CHAT_URL).
 *
 * - Creates your account the first time you open the app after onboarding.
 * - Keeps one WebSocket open while the app is open, so messages arrive the moment they're sent.
 * - Messages you send show at once and are kept until the server confirms them; anything still
 *   unconfirmed is sent again after a reconnect (the server ignores duplicates).
 * - Reconnects on its own: straight away when the app comes back to the front, otherwise with a
 *   short back-off.
 */
import { useSyncExternalStore } from 'react';
import { AppState as RNAppState, Platform } from 'react-native';
import { router } from 'expo-router';
import { actions, getState, personById, registerNet, saveNow, setState } from '@/store';
import { showToast } from '@/lib/toast';
import type { AppState, DirectMessage, FlatmateListing, GroupSummary, NotifyPrefs, Person, PlanInfo, Thread } from '@/data/types';

const BASE = process.env.EXPO_PUBLIC_UNICIRCLE_CHAT_URL?.replace(/\/$/, '');
export const socialAvailable = !!BASE;

// ---------------------------------------------------------------------------------------------
// Connection status, for "Connecting…" hints

export type SocialStatus = 'off' | 'connecting' | 'online';
let status: SocialStatus = 'off';
const listeners = new Set<() => void>();
function setStatus(next: SocialStatus) {
  if (next === status) return;
  status = next;
  listeners.forEach((l) => l());
}
export function useSocialStatus(): SocialStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
    () => status,
  );
}

/** The chat on screen right now, so its messages are marked read and don't pop up a banner. */
let activeThread: string | null = null;
export function setActiveThread(id: string | null) {
  activeThread = id;
}

/** The group chat on screen right now: it counts as read. */
let activeGroup: string | null = null;
export function setActiveGroup(id: string | null) {
  activeGroup = id;
  if (id) wsSend({ type: 'gread', id });
}
export const getActiveGroup = () => activeGroup;
/** The group on screen has nothing unread, whatever the server counted a moment before. */
const withActive = (groups: GroupSummary[]) => groups.map((g) => (g.id === activeGroup ? { ...g, unread: 0 } : g));

/** Other parts of the app (groups) listen for their own live events. */
const eventHooks = new Set<(e: { type: string } & Record<string, any>) => void>();
export function onSocialEvent(fn: (e: { type: string } & Record<string, any>) => void) {
  eventHooks.add(fn);
  return () => eventHooks.delete(fn);
}
/** The app is in the background (or the browser tab is hidden). */
function appHidden() {
  if (Platform.OS === 'web') return typeof document !== 'undefined' && document.visibilityState === 'hidden';
  return RNAppState.currentState === 'background' || RNAppState.currentState === 'inactive';
}
/** Sends something small over the live connection, if it's up. */
export function wsSend(msg: object): boolean {
  if (!ws || !ready) return false;
  ws.send(JSON.stringify(msg));
  return true;
}
export { toPerson };
export type { ServerPerson };

// ---------------------------------------------------------------------------------------------
// Server data -> app data

interface ServerPerson {
  id: string;
  name: string;
  university: string;
  course: string;
  year: string;
  color: string;
  friendIds: string[];
  online: boolean;
  verified?: boolean;
  suspended?: boolean;
}
interface ServerMe {
  id: string;
  name?: string;
  course?: string;
  year?: string;
  university: string;
  verified?: boolean;
  admin?: boolean;
  suspended?: boolean;
}
interface ServerMessage {
  id: string;
  from: string;
  to: string;
  text: string;
  at: string;
  clientId?: string;
}
interface Social {
  people: ServerPerson[];
  friends: string[];
  incoming: string[];
  outgoing: string[];
  blocked?: string[];
}
interface Flatmates {
  listings: FlatmateListing[];
  people: ServerPerson[];
}

const toPerson = (p: ServerPerson): Person => ({
  id: p.id,
  name: p.name,
  university: p.university,
  course: p.course,
  year: p.year,
  color: p.color,
  friendIds: p.friendIds,
  online: p.online,
  verified: !!p.verified,
  ...(p.suspended !== undefined ? { suspended: p.suspended } : {}),
});

function mergePeople(list: Person[], incoming: ServerPerson[]): Person[] {
  const byId = new Map(list.map((p) => [p.id, p]));
  for (const p of incoming) byId.set(p.id, { ...byId.get(p.id), ...toPerson(p) });
  return [...byId.values()];
}

function toMessage(m: ServerMessage, myId: string): DirectMessage {
  return { id: m.id, fromId: m.from === myId ? 'me' : m.from, text: m.text, at: m.at, clientId: m.clientId };
}

const ERRORS: Record<string, string> = {
  'not-friends': 'Not sent. You can message each other once you’re friends.',
  verify: 'Not sent. Confirm your university email first (Circle tab).',
  'other-uni': 'Not sent. You can only message students at your university.',
  'no-such-user': 'Not sent. This account no longer exists.',
  blocked: 'Not sent. You can’t message this person.',
  suspended: 'Not sent. Your account is suspended.',
  'slow-down': 'Not sent. You’re sending messages very quickly, try again in a moment.',
  empty: 'Not sent.',
};

/** Put one message into its conversation: replaces your unconfirmed copy, never duplicates. */
function placeMessage(s: AppState, m: ServerMessage): AppState {
  const myId = s.account?.id;
  if (!myId) return s;
  const other = m.from === myId ? m.to : m.from;
  const id = `dm_${other}`;
  const msg = toMessage(m, myId);
  const mine = m.from === myId;
  let threads: Thread[] = s.threads.some((t) => t.id === id) ? s.threads : [{ id, participantIds: [other], messages: [], unread: 0 }, ...s.threads];
  threads = threads.map((t) => {
    if (t.id !== id) return t;
    const at = t.messages.findIndex((x) => x.id === m.id || (mine && !!m.clientId && x.clientId === m.clientId));
    if (at >= 0) return { ...t, messages: t.messages.map((x, i) => (i === at ? msg : x)) };
    const reading = activeThread === id;
    return { ...t, messages: [...t.messages, msg], unread: mine || reading ? t.unread : t.unread + 1 };
  });
  return { ...s, threads };
}

type Snapshot = Social & { me?: ServerMe; codesOn?: boolean; plan?: PlanInfo; groups?: GroupSummary[]; notify?: NotifyPrefs; threads: { with: string; messages: ServerMessage[]; unread: number }[]; flatmates: Flatmates };

function applySnapshot(d: Snapshot) {
  setState((s) => {
    const myId = s.account?.id;
    if (!myId || !s.account) return s;
    const verified = !!d.me?.verified;
    // Your university is the one your university email proved.
    const university = verified && d.me?.university ? d.me.university : s.profile.university;
    const fromServer: Thread[] = d.threads.map((t) => ({
      id: `dm_${t.with}`,
      participantIds: [t.with],
      messages: t.messages.map((m) => toMessage(m, myId)),
      unread: activeThread === `dm_${t.with}` ? 0 : t.unread,
    }));
    const ids = new Set(fromServer.map((t) => t.id));
    // Keep conversations you've opened but not written in yet, and anything not yet confirmed.
    const threads = [...fromServer, ...s.threads.filter((t) => !ids.has(t.id) && t.participantIds.length === 1).map((t) => ({ ...t, messages: t.messages.filter((m) => m.pending || m.failed) }))];
    for (const old of s.threads) {
      const unsent = old.messages.filter((m) => (m.pending || m.failed) && m.clientId);
      const t = threads.find((x) => x.id === old.id);
      if (!t || !ids.has(old.id)) continue;
      for (const m of unsent) if (!t.messages.some((x) => x.clientId === m.clientId)) t.messages.push(m);
    }
    return {
      ...s,
      account: { ...s.account, verified, codesOn: !!d.codesOn, admin: !!d.me?.admin, suspended: !!d.me?.suspended },
      blocked: d.blocked ?? s.blocked,
      plan: d.plan ?? s.plan,
      groups: d.groups ? withActive(d.groups) : s.groups,
      notify: d.notify ?? s.notify,
      profile: university === s.profile.university ? s.profile : { ...s.profile, university },
      people: mergePeople(s.people, [...d.people, ...d.flatmates.people]),
      friends: d.friends,
      friendRequests: d.incoming,
      sentRequests: d.outgoing,
      threads,
      flatmates: d.flatmates.listings,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// HTTP

class SignedOut extends Error {}

/** An error from the server, with its status and the short `code` it sent (limit, verify, plus…). */
export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function call<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const token = getState().account?.token;
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401 && token) {
    // Only the key this phone still uses counts: a request sent just before signing in to another
    // account (checkVerify) comes back 401 for the old key, and must not sign the new one out.
    if (!switching && getState().account?.token === token) signedOut();
    throw new SignedOut();
  }
  if (!res.ok) throw new ApiError(json.error || `Request failed (${res.status})`, res.status, json.code);
  return json as T;
}

/** The server doesn't know this account any more: start a fresh one and reload everything. */
function signedOut() {
  setState((s) => ({ ...s, account: undefined, people: [], friends: [], friendRequests: [], sentRequests: [], blocked: [], threads: [], groups: [], flatmates: [] }));
  ws?.close();
}

let registering: Promise<boolean> | null = null;
function ensureAccount(): Promise<boolean> {
  const s = getState();
  if (!BASE || stopped || !s.profile.onboarded) return Promise.resolve(false);
  if (s.account) return Promise.resolve(true);
  registering ??= (async () => {
    const { profile } = getState();
    const r = await call<{ token: string; me: { id: string } }>('/api/register', 'POST', {
      name: profile.name,
      university: profile.university,
      course: profile.course,
      year: profile.year,
    });
    setState((x) => ({ ...x, account: { id: r.me.id, token: r.token } }));
    saveNow();
    // Put a flatmate profile made before the account existed on the server too.
    const fm = getState().myFlatmate;
    if (fm) call('/api/flatmate', 'PUT', { profile: fm }).catch(() => {});
    return true;
  })().finally(() => {
    registering = null;
  });
  return registering;
}

// ---------------------------------------------------------------------------------------------
// WebSocket

let ws: WebSocket | null = null;
let ready = false; // signed in on this socket
let retries = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let pinger: ReturnType<typeof setInterval> | null = null;
let started = false;
/** Set while an account is being deleted, so nothing quietly signs up again before the app resets. */
let stopped = false;
/** Set while a code is being checked: it may move this phone to an existing account. */
let switching = false;

function schedule(ms?: number) {
  if (timer) clearTimeout(timer);
  const wait = ms ?? Math.min(400 * 2 ** retries++, 5000);
  timer = setTimeout(connect, wait);
}

async function connect() {
  if (!BASE || ws || stopped) return;
  let ok = false;
  try {
    ok = await ensureAccount();
  } catch {
    setStatus('connecting');
    return schedule();
  }
  if (!ok || ws || stopped) return;
  const token = getState().account!.token;
  setStatus('connecting');
  const sock = new WebSocket(`${BASE.replace(/^http/, 'ws')}/ws`);
  ws = sock;
  ready = false;
  sock.onopen = () => sock.send(JSON.stringify({ type: 'auth', token }));
  sock.onmessage = (e) => {
    try {
      handle(JSON.parse(String(e.data)));
    } catch (err) {
      console.warn('[social] bad message', err);
    }
  };
  sock.onerror = () => sock.close();
  sock.onclose = (e) => {
    if (ws !== sock) return;
    ws = null;
    ready = false;
    if (pinger) clearInterval(pinger);
    // Mid sign-in, or signed in to another account (4002): checkVerify reconnects with the new account.
    if (switching || e.code === 4002) return;
    if (e.code === 4001) signedOut();
    if (!getState().profile.onboarded) return setStatus('off');
    setStatus('connecting');
    schedule(e.code === 4001 ? 0 : undefined);
  };
}

function handle(e: { type: string } & Record<string, any>) {
  if (e.type === 'snapshot') {
    ready = true;
    retries = 0;
    setStatus('online');
    if (appHidden()) ws?.send(JSON.stringify({ type: 'away', away: true }));
    applySnapshot(e as never);
    flush();
    if (pinger) clearInterval(pinger);
    // A small message every 25 seconds keeps the connection (and the server) awake while the app is open.
    pinger = setInterval(() => ws?.readyState === 1 && ws.send('{"type":"ping"}'), 25_000);
  } else if (e.type === 'message' || e.type === 'ack') {
    const m = e.message as ServerMessage;
    if (e.from) actions.rememberPeople([toPerson(e.from)]);
    setState((s) => placeMessage(s, m));
    const myId = getState().account?.id;
    if (e.type === 'message' && m.from !== myId) {
      const id = `dm_${m.from}`;
      if (activeThread === id) ws?.send(JSON.stringify({ type: 'read', with: m.from }));
      else {
        const name = personById(getState(), m.from).name;
        showToast({ title: name, body: m.text, icon: 'chatbubble-outline', quiet: true, action: { label: 'Reply', onPress: () => router.push({ pathname: '/chat/[id]', params: { id } }) } }, 4000);
      }
    }
  } else if (e.type === 'error' && e.clientId) {
    setState((s) => ({
      ...s,
      threads: s.threads.map((t) => ({
        ...t,
        messages: t.messages.map((m) => (m.clientId === e.clientId ? { ...m, pending: false, failed: true, error: ERRORS[e.reason] || 'Not sent.' } : m)),
      })),
    }));
  } else if (e.type === 'social') {
    const d = e as unknown as Social;
    setState((s) => ({ ...s, people: mergePeople(s.people, d.people), friends: d.friends, friendRequests: d.incoming, sentRequests: d.outgoing, blocked: d.blocked ?? s.blocked }));
  } else if (e.type === 'flatmates') {
    const d = e as unknown as Flatmates;
    setState((s) => ({ ...s, people: mergePeople(s.people, d.people), flatmates: d.listings }));
  } else if (e.type === 'presence') {
    setState((s) => ({ ...s, people: s.people.map((p) => (p.id === e.id ? { ...p, online: !!e.online } : p)) }));
  } else if (e.type === 'groups') {
    setState((s) => ({ ...s, groups: withActive(e.groups as GroupSummary[]) }));
  }
  eventHooks.forEach((fn) => fn(e));
}

/** Send everything that hasn't been confirmed yet, oldest first. */
function flush() {
  if (!ws || !ready) return;
  const unsent = getState()
    .threads.flatMap((t) => t.messages.filter((m) => m.pending && m.clientId).map((m) => ({ to: t.participantIds[0], m })))
    .sort((a, b) => a.m.at.localeCompare(b.m.at));
  for (const { to, m } of unsent) ws.send(JSON.stringify({ type: 'send', to, text: m.text, clientId: m.clientId }));
}

/** Re-read everything from the server (after something didn't go through). */
async function refresh() {
  try {
    applySnapshot(await call('/api/me'));
  } catch {
    /* the socket will catch up when it reconnects */
  }
}

// ---------------------------------------------------------------------------------------------
// Public

/** Connect and stay connected. Safe to call more than once. */
export function startSocial() {
  if (!BASE) return;
  stopped = false;
  if (!started) {
    started = true;
    registerNet({
      send(threadId, text, clientId) {
        const to = threadId.replace(/^dm_/, '');
        if (ws && ready) ws.send(JSON.stringify({ type: 'send', to, text, clientId }));
        else if (!ws) connect();
      },
      read(personId) {
        if (ws && ready) ws.send(JSON.stringify({ type: 'read', with: personId }));
      },
      friends(action, id) {
        call(`/api/friends/${action}`, 'POST', { id }).catch((e) => {
          if (!(e instanceof SignedOut)) showToast({ title: 'Couldn’t do that', body: e instanceof Error ? e.message : 'Try again.', icon: 'alert-circle-outline', quiet: true });
          refresh();
        });
      },
      profile(p) {
        if (!getState().account) return;
        if (profileTimer) clearTimeout(profileTimer);
        profileTimer = setTimeout(() => call('/api/me', 'PUT', { name: p.name, university: p.university, course: p.course, year: p.year }).catch(() => {}), 600);
      },
      flatmate(p) {
        if (getState().account) call('/api/flatmate', 'PUT', { profile: p }).catch(() => {});
      },
    });
    // Come straight back when the app returns to the front.
    const wake = () => {
      if (!ws && getState().profile.onboarded) {
        retries = 0;
        schedule(0);
      }
    };
    // In the background, the server sends notifications instead of live updates.
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        wsSend({ type: 'away', away: appHidden() });
        if (!appHidden()) wake();
      });
      window.addEventListener('online', wake);
    } else
      RNAppState.addEventListener('change', (st) => {
        wsSend({ type: 'away', away: st !== 'active' });
        if (st === 'active') wake();
      });
  }
  if (!ws) connect();
}
let profileTimer: ReturnType<typeof setTimeout> | null = null;

/** Find students by name, course or university. An empty search gives suggestions. */
export async function searchPeople(q: string): Promise<Person[]> {
  if (!BASE || !(await ensureAccount())) return [];
  const r = await call<{ people: ServerPerson[] }>(`/api/people?q=${encodeURIComponent(q)}`);
  const people = r.people.map(toPerson);
  actions.rememberPeople(people);
  return people;
}

/**
 * Email a 6-digit code to a university address. Resolves to the university the address belongs
 * to; throws with a message to show if it can't be used.
 */
export async function startVerify(email: string): Promise<{ university: string; devCode?: string }> {
  if (!BASE || !(await ensureAccount())) throw new Error('You’re offline. Try again when you’re connected.');
  return call('/api/verify/start', 'POST', { email });
}

// ---------------------------------------------------------------------------------------------
// Safety

/**
 * Block or unblock someone. Blocking ends a friendship and any requests, and hides you from each
 * other. They aren't told. Shows at once; put right from the server if it didn't go through.
 */
export async function setBlocked(id: string, blocked: boolean) {
  setState((s) => ({
    ...s,
    blocked: blocked ? [...new Set([...(s.blocked || []), id])] : (s.blocked || []).filter((x) => x !== id),
    ...(blocked
      ? { friends: s.friends.filter((x) => x !== id), friendRequests: s.friendRequests.filter((x) => x !== id), sentRequests: s.sentRequests.filter((x) => x !== id) }
      : {}),
  }));
  if (!BASE || !(await ensureAccount())) return;
  try {
    await call('/api/block', 'POST', { id, blocked });
  } catch (e) {
    refresh();
    throw e;
  }
}

/** Report someone to UniCircle. `block` blocks them at the same time. */
export async function reportPerson(id: string, reason: string, opts: { note?: string; block?: boolean } = {}) {
  if (!BASE || !(await ensureAccount())) throw new Error('You’re offline. Try again when you’re connected.');
  await call('/api/report', 'POST', { id, reason, note: opts.note, block: !!opts.block });
  if (opts.block) setState((s) => ({ ...s, blocked: [...new Set([...(s.blocked || []), id])], friends: s.friends.filter((x) => x !== id) }));
}

/** Admin only: suspend someone from UniCircle, or lift it. */
export async function suspendPerson(id: string, suspended: boolean) {
  const r = await call<{ suspended: boolean }>('/api/admin/suspend', 'POST', { id, suspended });
  setState((s) => ({ ...s, people: s.people.map((p) => (p.id === id ? { ...p, suspended: r.suspended } : p)) }));
  return r.suspended;
}

/** A message to the people who run UniCircle. Works without an account. */
export async function sendContact(message: string, email: string) {
  if (!BASE) throw new Error('You’re offline. Try again when you’re connected.');
  await call('/api/contact', 'POST', { message, email });
}

/**
 * Check the code from the email. On success you're verified and everything reloads. If the email
 * already has an account (they've used UniCircle on another phone), this phone signs in to it, and
 * their friends and messages come back. Returns true when that happened.
 */
export async function checkVerify(code: string): Promise<boolean> {
  switching = true;
  try {
    const snap = await call<Snapshot & { signedIn?: { id: string; token: string } }>('/api/verify/check', 'POST', { code });
    if (!snap.signedIn) {
      applySnapshot(snap);
      return false;
    }
    const { id, token } = snap.signedIn;
    const sock = ws;
    ws = null;
    ready = false;
    if (pinger) clearInterval(pinger);
    sock?.close();
    const me = snap.me;
    setState((s) => ({
      ...s,
      account: { id, token },
      threads: [],
      profile: { ...s.profile, name: me?.name || s.profile.name, course: me?.course || s.profile.course, year: me?.year || s.profile.year },
    }));
    applySnapshot(snap);
    await saveNow();
    return true;
  } finally {
    switching = false;
    if (!ws && !stopped) schedule(0);
  }
}

/** Everything the server holds about you, for Download my data. */
export async function exportServerData(): Promise<unknown> {
  if (!BASE || !getState().account) return null;
  return call('/api/me/export');
}

// ---------------------------------------------------------------------------------------------
// Account calls for AI, payments and backups

/** Calls the server as this account, signing up first if needed. Throws ApiError with a code. */
export async function serverCall<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (!BASE) throw new ApiError('UniCircle’s server isn’t set up.', 0, 'off');
  if (!(await ensureAccount().catch(() => false))) throw new ApiError('You’re offline.', 0, 'offline');
  try {
    return await call<T>(path, method, body);
  } catch (e) {
    if (e instanceof ApiError || e instanceof SignedOut) throw e;
    throw new ApiError('You’re offline.', 0, 'offline');
  }
}

/** Keeps your plan and usage up to date from a server reply. */
export function setPlan(plan?: PlanInfo | null) {
  if (plan && typeof plan === 'object' && plan.limits) setState((s) => ({ ...s, plan }));
}

/** Gets the latest plan and usage from the server. False when it couldn't be reached. */
export async function refreshPlan(): Promise<boolean> {
  try {
    setPlan(await serverCall<PlanInfo>('/api/plan'));
    return true;
  } catch {
    return false;
  }
}

/**
 * Sends a lecture recording for transcription. Long recordings take a while (about a fifth of their
 * length); the server keeps the connection alive meanwhile.
 */
// ---------------------------------------------------------------------------------------------
// UniCircle Plus. The server checks everything with Stripe; the app only starts things and shows them.

/** Opens Stripe's secure payment page for Plus. On the web only: in the iPhone app, Plus will use Apple's payments. */
export async function startCheckout(price: 'plus_monthly' | 'plus_annual') {
  const { url } = await serverCall<{ url: string }>('/api/billing/checkout', 'POST', { price, returnUrl: appOrigin() });
  if (typeof window !== 'undefined') window.location.assign(url);
}

/** Asks the server to check with Stripe again: after paying, and for "Restore purchases". */
export async function syncBilling(): Promise<boolean> {
  const r = await serverCall<PlanInfo & { restored: boolean }>('/api/billing/sync', 'POST', {});
  setPlan(r);
  return r.restored;
}

/** Cancel (Plus runs to the end of the paid period) or undo that. */
export async function setPlusCancelled(cancel: boolean) {
  setPlan(await serverCall<PlanInfo>(cancel ? '/api/billing/cancel' : '/api/billing/resume', 'POST', {}));
}

/** Stripe's page for changing the card and seeing receipts. */
export async function openBillingPage() {
  const { url } = await serverCall<{ url: string }>('/api/billing/portal', 'POST', { returnUrl: appOrigin() });
  if (typeof window !== 'undefined') window.location.assign(url);
}

function appOrigin() {
  return Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : 'https://unicircle-fpnq.onrender.com';
}

export async function uploadRecording(uri: string, seconds: number): Promise<{ text: string; segments: { start: number; end: number; text: string }[]; minutes: number; quota?: PlanInfo }> {
  if (!BASE) throw new ApiError('UniCircle’s server isn’t set up.', 0, 'off');
  if (!(await ensureAccount().catch(() => false))) throw new ApiError('You’re offline.', 0, 'offline');
  const blob = await (await fetch(uri)).blob();
  let res: Response;
  try {
    res = await fetch(`${BASE}/api/ai/transcribe?seconds=${Math.max(1, Math.round(seconds))}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${getState().account!.token}`, 'Content-Type': blob.type || 'audio/mp4' },
      body: blob,
    });
  } catch {
    throw new ApiError('The connection dropped while transcribing. Keep UniCircle open and try again.', 0, 'offline');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new ApiError(json.error || `Request failed (${res.status})`, json.status || res.status, json.code);
  setPlan(json.quota);
  return json;
}

/** Tells the server about a crash or error: what went wrong and where, never what was typed. */
export function reportError(err: unknown, where: string) {
  if (!BASE) return;
  const e = err instanceof Error ? err : new Error(String(err));
  const token = getState().account?.token;
  fetch(BASE + '/api/client-error', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ message: e.message.slice(0, 500), stack: (e.stack || '').slice(0, 2000), where, platform: Platform.OS, version: '1.0' }),
  }).catch(() => {});
}

/**
 * Delete your account, friendships and messages from the server, and disconnect. The caller resets
 * the app straight after; nothing reconnects until onboarding finishes and startSocial runs again.
 */
export async function deleteAccount() {
  if (!BASE || !getState().account) return;
  stopped = true;
  if (timer) clearTimeout(timer);
  if (pinger) clearInterval(pinger);
  const sock = ws;
  ws = null;
  ready = false;
  sock?.close();
  setStatus('off');
  await call('/api/me', 'DELETE');
}
