/**
 * Notifications in the iPhone and Android apps (expo-notifications). Deadline reminders are set on
 * the phone itself, so they work offline. Messages, groups and friend requests come through Expo's
 * push service, which needs the app's Expo project (set up with the App Store build); until then
 * only reminders are offered.
 */
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import type { DueReminder } from './reminders';

export type DeviceSupport = 'ok' | 'install' | 'unsupported';
export type DevicePermission = 'granted' | 'denied' | 'default';
export type DeviceSub = { kind: 'web'; endpoint: string; keys: { p256dh: string; auth: string } } | { kind: 'expo'; token: string };

export const remindsLocally = true;
const projectId: string | undefined = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
export const remoteReady = !!projectId;

export function support(): DeviceSupport {
  return 'ok';
}

const asPermission = (p: Notifications.NotificationPermissionsStatus): DevicePermission => (p.granted ? 'granted' : p.canAskAgain ? 'default' : 'denied');

export async function permission(): Promise<DevicePermission> {
  return asPermission(await Notifications.getPermissionsAsync());
}

export async function ask(): Promise<DevicePermission> {
  return asPermission(await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } }));
}

export function start(onOpen: (url: string) => void) {
  Notifications.setNotificationHandler({
    // The focus timer says so itself while the app is open.
    handleNotification: async (n) => {
      const quiet = String(n.request.content.data?.id ?? '').startsWith('focus');
      return { shouldShowBanner: !quiet, shouldShowList: !quiet, shouldPlaySound: false, shouldSetBadge: false };
    },
  });
  if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync('default', { name: 'UniCircle', importance: Notifications.AndroidImportance.DEFAULT }).catch(() => {});
  }
  const open = (r: Notifications.NotificationResponse | null) => {
    const url = r?.notification.request.content.data?.url;
    if (typeof url === 'string') onOpen(url);
  };
  Notifications.addNotificationResponseReceivedListener(open);
  // Opened from a notification while the app was closed.
  Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
}

export async function subscribe(_key: string): Promise<DeviceSub | null> {
  if (!projectId) return null;
  const token = await Notifications.getExpoPushTokenAsync({ projectId });
  return { kind: 'expo', token: token.data };
}

export async function current(): Promise<DeviceSub | null> {
  if (!projectId || (await permission()) !== 'granted') return null;
  try {
    return await subscribe('');
  } catch {
    return null;
  }
}

export async function unsubscribe(): Promise<DeviceSub | null> {
  const sub = await current();
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
  return sub;
}

/** Replaces the reminders set on this phone. */
export async function scheduleLocal(list: DueReminder[]): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const r of list) {
    await Notifications.scheduleNotificationAsync({
      content: { title: r.title, body: r.body, data: { url: r.url, id: r.id }, ...(r.id.startsWith('focus') ? { sound: 'default' } : {}) },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, ...(Platform.OS === 'android' ? { channelId: 'default' } : {}) },
    });
  }
}

/** "Send a test" before the app's Expo project is set up: a notification from the phone itself. */
export async function testLocal(): Promise<void> {
  await Notifications.scheduleNotificationAsync({ content: { title: 'UniCircle', body: 'Notifications are working.', data: { url: '/notifications' } }, trigger: null });
}
