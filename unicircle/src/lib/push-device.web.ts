/**
 * Notifications in the web app: standard web push through a small service worker (public/sw.js).
 * On an iPhone this works once UniCircle is on the Home Screen and opened from there (iOS 16.4+).
 */
import type { DueReminder } from './reminders';

export type DeviceSupport = 'ok' | 'install' | 'unsupported';
export type DevicePermission = 'granted' | 'denied' | 'default';
export type DeviceSub = { kind: 'web'; endpoint: string; keys: { p256dh: string; auth: string } } | { kind: 'expo'; token: string };

/** The web app asks the server to send deadline reminders; the phone apps set them on the phone. */
export const remindsLocally = false;
/** Messages, groups and friend requests can reach this device. */
export const remoteReady = true;

const hasWindow = typeof window !== 'undefined' && typeof navigator !== 'undefined';
const isApple = () => hasWindow && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const standalone = () => hasWindow && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

export function support(): DeviceSupport {
  if (!hasWindow) return 'unsupported';
  const able = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (able) return 'ok';
  // iPhone Safari only offers notifications to apps opened from the Home Screen.
  if (isApple() && !standalone()) return 'install';
  return 'unsupported';
}

export async function permission(): Promise<DevicePermission> {
  if (!hasWindow || !('Notification' in window)) return 'default';
  return Notification.permission as DevicePermission;
}

/** Must be the first thing a button press does: iPhone only asks during a tap. */
export async function ask(): Promise<DevicePermission> {
  if (!('Notification' in window)) return 'denied';
  return (await Notification.requestPermission()) as DevicePermission;
}

let registration: Promise<ServiceWorkerRegistration | null> | null = null;
function worker(): Promise<ServiceWorkerRegistration | null> {
  if (!hasWindow || !('serviceWorker' in navigator)) return Promise.resolve(null);
  registration ??= navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => null);
  return registration;
}

const toBytes = (b64u: string) => {
  const s = atob(b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64u.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);
const asSub = (s: PushSubscription): DeviceSub | null => {
  const j = s.toJSON();
  return j.endpoint && j.keys?.p256dh && j.keys?.auth ? { kind: 'web', endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } } : null;
};

/** Starts the service worker and listens for taps on notifications. */
export function start(onOpen: (url: string) => void) {
  if (!hasWindow || !('serviceWorker' in navigator)) return;
  worker();
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'open' && typeof e.data.url === 'string') onOpen(e.data.url);
  });
}

export async function subscribe(key: string): Promise<DeviceSub | null> {
  const reg = await worker();
  if (!reg) throw new Error('This browser can’t show notifications.');
  await navigator.serviceWorker.ready;
  const want = toBytes(key);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options?.applicationServerKey, want)) {
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
  return asSub(sub);
}

/** This device's subscription, if notifications are on. */
export async function current(): Promise<DeviceSub | null> {
  const reg = await worker();
  const sub = reg && (await reg.pushManager.getSubscription().catch(() => null));
  return sub ? asSub(sub) : null;
}

export async function unsubscribe(): Promise<DeviceSub | null> {
  const reg = await worker();
  const sub = reg && (await reg.pushManager.getSubscription().catch(() => null));
  if (!sub) return null;
  const out = asSub(sub);
  await sub.unsubscribe().catch(() => {});
  return out;
}

export async function scheduleLocal(_list: DueReminder[]): Promise<void> {}

/** The web app's test goes through the server (remoteReady), so there's nothing to do here. */
export async function testLocal(): Promise<void> {}
