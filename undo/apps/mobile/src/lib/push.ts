import { Platform } from 'react-native';
import { del, post } from './api';

/**
 * Web push: the browser gives UNDO an address at its push service (Google's for Chrome, Apple's
 * for Safari, Mozilla's for Firefox), the server sends encrypted notifications there, and the
 * service worker (public/sw.js) shows them. The iPhone and Android app builds need the App Store
 * and Google Play versions for notifications, so on those this reports `native`.
 */
export type PushSupport =
  /** This browser can show notifications from UNDO. */
  | 'supported'
  /** The iPhone or Android app build. */
  | 'native'
  /** Safari on iPhone or iPad: only once UNDO is added to the Home Screen and opened from there. */
  | 'ios-home-screen'
  /** Not over https, so the browser won't allow it. */
  | 'insecure'
  /** This browser can't show notifications from websites. */
  | 'unsupported';

/** On: this device gets notifications for this account. Blocked: the browser's settings say no. */
export type DeviceState = 'on' | 'off' | 'blocked';

/** Who turned notifications on in this browser, and when the server last had this device's address. */
const OWNER_KEY = 'undo.push.owner';
/** The server is reminded of this device's address at least this often (in case it dropped it). */
const RESYNC_MS = 24 * 3600_000;

interface Owner {
  userId: string;
  endpoint: string;
  syncedAt: number;
}

export class PushSetupError extends Error {
  constructor(
    public readonly code: 'dismissed' | 'blocked' | 'unsupported' | 'again' | 'failed',
    message: string,
  ) {
    super(message);
    this.name = 'PushSetupError';
  }
}

function isIos(): boolean {
  const nav = globalThis.navigator;
  if (!nav) return false;
  // iPads ask for desktop sites and say "MacIntel", but have a touch screen.
  return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  const nav = globalThis.navigator as (Navigator & { standalone?: boolean }) | undefined;
  return nav?.standalone === true || !!globalThis.matchMedia?.('(display-mode: standalone)').matches;
}

export function isIosDevice(): boolean {
  return Platform.OS === 'web' ? isIos() : Platform.OS === 'ios';
}

export function pushSupport(): PushSupport {
  if (Platform.OS !== 'web') return 'native';
  if (!globalThis.isSecureContext) return 'insecure';
  const nav = globalThis.navigator;
  if (nav && 'serviceWorker' in nav && 'PushManager' in globalThis && 'Notification' in globalThis) return 'supported';
  // Safari on iPhone only offers notifications to web apps opened from the Home Screen.
  if (isIos() && !isStandalone()) return 'ios-home-screen';
  return 'unsupported';
}

function readOwner(): Owner | null {
  try {
    const raw = globalThis.localStorage?.getItem(OWNER_KEY);
    const o = raw ? (JSON.parse(raw) as Partial<Owner>) : null;
    return o && typeof o.userId === 'string' && typeof o.endpoint === 'string' && typeof o.syncedAt === 'number'
      ? (o as Owner)
      : null;
  } catch {
    return null;
  }
}

function writeOwner(owner: Owner | null): void {
  try {
    if (owner) globalThis.localStorage?.setItem(OWNER_KEY, JSON.stringify(owner));
    else globalThis.localStorage?.removeItem(OWNER_KEY);
  } catch {
    // Private browsing can refuse storage; notifications still work until the next sign-out.
  }
}

let registration: Promise<ServiceWorkerRegistration> | null = null;

/** Installs (or updates) the service worker. Web only; null where there's none. */
export function registerServiceWorker(): Promise<ServiceWorkerRegistration> | null {
  if (Platform.OS !== 'web' || !globalThis.isSecureContext || !globalThis.navigator || !('serviceWorker' in navigator)) {
    return null;
  }
  registration ??= navigator.serviceWorker
    .register('/sw.js', { scope: '/' })
    .then(() => navigator.serviceWorker.ready)
    .catch((err: unknown) => {
      registration = null;
      throw err;
    });
  return registration;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== 'supported') return null;
  const reg = await navigator.serviceWorker.getRegistration('/');
  return (await reg?.pushManager.getSubscription()) ?? null;
}

function fromB64url(value: string): Uint8Array<ArrayBuffer> {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function sameBytes(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.length) return false;
  const view = new Uint8Array(a);
  return view.every((v, i) => v === b[i]);
}

/** This browser's subscription for the server's current key (a new one if the key changed). */
async function subscriptionFor(reg: ServiceWorkerRegistration, vapidPublicKey: string): Promise<PushSubscription> {
  const key = fromB64url(vapidPublicKey);
  const existing = await reg.pushManager.getSubscription();
  if (existing && sameBytes(existing.options.applicationServerKey, key)) return existing;
  if (existing) await existing.unsubscribe().catch(() => undefined);
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

async function sendToServer(sub: PushSubscription): Promise<void> {
  const json = sub.toJSON();
  await post('/v1/push/subscriptions', {
    endpoint: sub.endpoint,
    keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' },
  });
}

/** Whether this device gets notifications for `userId`. */
export async function deviceState(userId: string): Promise<DeviceState> {
  if (pushSupport() !== 'supported') return 'off';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted') return 'off';
  const sub = await currentSubscription().catch(() => null);
  const owner = readOwner();
  return sub && owner?.userId === userId && owner.endpoint === sub.endpoint ? 'on' : 'off';
}

/**
 * Turns notifications on for this device. Call it straight from a tap: browsers only show the
 * permission prompt in response to one.
 */
export async function turnOnPush(vapidPublicKey: string, userId: string): Promise<void> {
  if (pushSupport() !== 'supported') throw new PushSetupError('unsupported', 'This browser can’t show notifications from UNDO.');
  const asked = Notification.permission !== 'granted';
  // First, before anything else is awaited: Safari only shows the prompt straight from a tap.
  const permission = asked ? await Notification.requestPermission() : 'granted';
  if (permission === 'denied') {
    throw new PushSetupError('blocked', 'Notifications are blocked for UNDO in this browser’s settings.');
  }
  if (permission !== 'granted') throw new PushSetupError('dismissed', 'Notifications weren’t allowed. Try again when you’re ready.');
  const reg = await registerServiceWorker()?.catch(() => null);
  if (!reg) throw new PushSetupError('failed', 'This browser couldn’t set up notifications. Reload the page and try again.');
  let sub: PushSubscription;
  try {
    sub = await subscriptionFor(reg, vapidPublicKey);
  } catch (err) {
    // Some browsers need a fresh tap after the permission prompt.
    if (asked && err instanceof DOMException && err.name === 'NotAllowedError') {
      throw new PushSetupError('again', 'Allowed. Tap “Turn on” once more to finish.');
    }
    throw new PushSetupError('failed', 'This browser couldn’t set up notifications. Try again in a moment.');
  }
  try {
    await sendToServer(sub);
  } catch (err) {
    await sub.unsubscribe().catch(() => undefined);
    writeOwner(null);
    throw err;
  }
  writeOwner({ userId, endpoint: sub.endpoint, syncedAt: Date.now() });
}

/** Turns notifications off for this device (the browser forgets its address, so nothing more can arrive). */
export async function turnOffPush(): Promise<void> {
  const sub = await currentSubscription().catch(() => null);
  if (sub) {
    await del('/v1/push/subscriptions', { endpoint: sub.endpoint }).catch(() => undefined);
    await sub.unsubscribe().catch(() => undefined);
  }
  writeOwner(null);
}

/**
 * On signing out. The server forgets this device while the session still works (`server`), and the
 * browser always forgets its address, so the next person to sign in here starts with notifications off.
 */
export async function forgetPushOnThisDevice({ server }: { server: boolean }): Promise<void> {
  if (Platform.OS !== 'web') return;
  const sub = await currentSubscription().catch(() => null);
  if (sub) {
    if (server) await del('/v1/push/subscriptions', { endpoint: sub.endpoint }).catch(() => undefined);
    await sub.unsubscribe().catch(() => undefined);
  }
  writeOwner(null);
}

/**
 * When the app starts: if this person turned notifications on here, make sure the server still has
 * this device's address (the browser can change it, and the server drops ones that stop working).
 */
export async function syncPush(vapidPublicKey: string, userId: string, force = false): Promise<void> {
  if (pushSupport() !== 'supported' || Notification.permission !== 'granted') return;
  const owner = readOwner();
  if (owner?.userId !== userId) return;
  const reg = await registerServiceWorker();
  if (!reg) return;
  const sub = await subscriptionFor(reg, vapidPublicKey);
  if (!force && sub.endpoint === owner.endpoint && Date.now() - owner.syncedAt < RESYNC_MS) return;
  await sendToServer(sub);
  writeOwner({ userId, endpoint: sub.endpoint, syncedAt: Date.now() });
}

/** Runs `open` with the app path of a notification that was tapped while the app was already open. */
export function onNotificationOpen(open: (path: string) => void): () => void {
  if (Platform.OS !== 'web' || !globalThis.navigator || !('serviceWorker' in navigator)) return () => undefined;
  const listener = (event: MessageEvent) => {
    const data = event.data as { type?: unknown; url?: unknown } | null;
    if (data?.type !== 'undo.open' || typeof data.url !== 'string') return;
    if (!data.url.startsWith('/') || data.url.startsWith('//')) return;
    open(data.url);
  };
  navigator.serviceWorker.addEventListener('message', listener);
  return () => navigator.serviceWorker.removeEventListener('message', listener);
}
