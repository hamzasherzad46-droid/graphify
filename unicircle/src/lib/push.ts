/**
 * Notifications: your settings (kept on the server so every device follows them), switching them
 * on for this device, "Send a test", opening the right screen from a notification, and keeping
 * deadline reminders up to date as your deadlines change.
 */
import { router } from 'expo-router';
import type { NotifyPrefs } from '@/data/types';
import { getState, saveNow, setState, subscribeStore, useApp } from '@/store';
import { onSocialEvent, serverCall } from '@/lib/social';
import * as device from './push-device';
import type { DevicePermission, DeviceSub, DeviceSupport } from './push-device';
import { classReminders, smartReminders, timerReminders, upcomingReminders } from './reminders';

export type { DevicePermission, DeviceSupport };
export const DEFAULT_PREFS: NotifyPrefs = { messages: true, groups: true, friends: true, deadlines: true, classes: true, focus: true, study: true, money: false, preview: true };
/** Messages, groups and friend requests can reach this device (always on the web). */
export const remoteReady = device.remoteReady;
export const deviceSupport = device.support;
export const devicePermission = device.permission;

export class PushError extends Error {
  code: 'blocked' | 'dismissed' | 'unsupported';
  constructor(code: PushError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

export function usePrefs(): NotifyPrefs {
  const s = useApp();
  return { ...DEFAULT_PREFS, ...(s.notify || {}) };
}

export async function setPref(key: keyof NotifyPrefs, value: boolean) {
  const before = getState().notify;
  setState((s) => ({ ...s, notify: { ...DEFAULT_PREFS, ...(s.notify || {}), [key]: value } }));
  try {
    const r = await serverCall<{ prefs: NotifyPrefs }>('/api/push/prefs', 'PUT', { [key]: value });
    setState((s) => ({ ...s, notify: r.prefs }));
  } catch (e) {
    setState((s) => ({ ...s, notify: before }));
    throw e;
  }
}

const forServer = (sub: DeviceSub) => (sub.kind === 'expo' ? { token: sub.token } : { endpoint: sub.endpoint });

/** Turns notifications on for this device. Call straight from a tap: iPhone only asks during one. */
export async function enablePush(): Promise<void> {
  if (device.support() !== 'ok') throw new PushError('unsupported', 'This device can’t show notifications.');
  const perm = await device.ask();
  if (perm === 'denied') throw new PushError('blocked', 'Notifications are blocked for UniCircle. Turn them on in your phone’s Settings.');
  if (perm !== 'granted') throw new PushError('dismissed', 'Notifications weren’t turned on.');
  if (device.remoteReady) {
    const { key } = await serverCall<{ key: string }>('/api/push');
    const sub = await device.subscribe(key);
    if (sub) await serverCall('/api/push/subscribe', 'POST', sub);
  }
  setState((s) => ({ ...s, pushOn: true }));
  saveNow();
  lastPlan = null;
  planReminders(true);
}

export async function disablePush(): Promise<void> {
  const sub = await device.unsubscribe().catch(() => null);
  setState((s) => ({ ...s, pushOn: false }));
  saveNow();
  lastPlan = null;
  if (!sub) return;
  const r = await serverCall<{ devices: number }>('/api/push/unsubscribe', 'POST', forServer(sub)).catch(() => null);
  // No devices left: the server has no reason to keep your upcoming deadlines.
  if (r && r.devices === 0) await serverCall('/api/push/reminders', 'PUT', { items: [] }).catch(() => {});
}

/** Sends a test notification to every device on the account, and says how it went. */
export async function sendTestPush(): Promise<{ sent: number; failed: number }> {
  if (!device.remoteReady) {
    await device.testLocal();
    return { sent: 1, failed: 0 };
  }
  return serverCall<{ sent: number; failed: number }>('/api/push/test', 'POST');
}

// ---------------------------------------------------------------------------------------------
// Deadline and focus timer reminders

let timer: ReturnType<typeof setTimeout> | null = null;
let lastPlan: string | null = null;

export function planReminders(soon = false) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(syncReminders, soon ? 0 : 3000);
}

async function syncReminders() {
  const s = getState();
  const prefs = { ...DEFAULT_PREFS, ...(s.notify || {}) };
  // Soonest first, up to what a phone can hold (iPhone keeps 64) or the server accepts.
  const fixed = s.pushOn ? [...(prefs.focus ? timerReminders(s) : []), ...(prefs.classes ? classReminders(s) : []), ...(prefs.deadlines ? upcomingReminders(s) : [])] : [];
  // Sent by our server, money reminders say when, and nothing else: Money stays on the phone.
  const smart = s.pushOn ? smartReminders(s, fixed, prefs, device.remindsLocally) : [];
  const list = [...fixed, ...smart].sort((a, b) => a.at - b.at).slice(0, device.remindsLocally ? 60 : 100);
  const plan = JSON.stringify(list);
  if (plan === lastPlan) return;
  try {
    if (device.remindsLocally) {
      if (list.length && (await device.permission()) !== 'granted') return;
      await device.scheduleLocal(list);
    } else {
      // Nothing to send and nothing sent before: leave the server alone.
      if (!s.account || (!list.length && lastPlan === null)) return;
      await serverCall('/api/push/reminders', 'PUT', { items: list });
    }
    lastPlan = plan;
  } catch {
    // Tried again at the next change.
  }
}

// ---------------------------------------------------------------------------------------------
// Start

/** Opens the screen a notification points at (an address inside the app only). */
function openUrl(url: string, tries = 0) {
  if (!/^\/(?!\/)[A-Za-z0-9/_-]*$/.test(url)) return;
  try {
    router.push(url as never);
  } catch {
    // The app is still starting: try again in a moment.
    if (tries < 6) setTimeout(() => openUrl(url, tries + 1), 400);
  }
}

let started = false;
let checked = false;

export function startPush() {
  if (started) return;
  started = true;
  device.start((url) => openUrl(url));
  let prev: unknown[] = [];
  subscribeStore(() => {
    const s = getState();
    const cur = [s.assignments, s.exams, s.reminders, s.modules, s.notify, s.pushOn, s.account?.id, s.timer, s.sessions, s.classLead, s.breaks, s.studyPrefs, s.focus, s.decks, s.money];
    // The focus timer straight away: it can end in a few minutes, or the app may be closed now.
    if (cur.some((x, i) => x !== prev[i])) planReminders(s.timer !== prev[7]);
    prev = cur;
  });
  planReminders();
  // Once per launch, after connecting: remind the server about this device (signed in on a new
  // phone, or the server forgot it), or notice notifications were turned off in Settings.
  onSocialEvent((e) => {
    if (e.type !== 'snapshot' || checked || !getState().pushOn) return;
    checked = true;
    (async () => {
      if ((await device.permission()) !== 'granted') return setState((s) => ({ ...s, pushOn: false }));
      const sub = device.remoteReady ? await device.current() : null;
      if (sub) await serverCall('/api/push/subscribe', 'POST', sub);
    })().catch(() => {});
  });
}
