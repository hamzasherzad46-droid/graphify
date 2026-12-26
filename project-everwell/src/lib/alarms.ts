import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { hasGone, isDone, moment } from '../rules/reminders';
import { getState, listenToState } from '../state/store';
import type { Note } from '../state/types';

const CHANNEL = 'reminders';
/** An iPhone keeps at most 64 waiting for each app. */
const MOST = 60;

const ready = async (): Promise<void> => {
  // Android won't ask about notifications until there's somewhere for them to go.
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Reminders',
      importance: Notifications.AndroidImportance.HIGH,
    });
};

/** Asks the phone if we may show reminders. Only when someone saves one with a time. */
export const mayRemind = async (): Promise<boolean> => {
  try {
    await ready();
    const now = await Notifications.getPermissionsAsync();
    if (now.granted) return true;
    return now.canAskAgain ? (await Notifications.requestPermissionsAsync()).granted : false;
  } catch {
    return false;
  }
};

const triggerFor = ({ when }: Note): Notifications.SchedulableNotificationTriggerInput => {
  const { day, time, repeat } = when!;
  const date = moment(day, time);
  const at = { hour: date.getHours(), minute: date.getMinutes(), channelId: CHANNEL };
  const { DAILY, WEEKLY, DATE } = Notifications.SchedulableTriggerInputTypes;
  if (repeat === 'day') return { type: DAILY, ...at };
  // Sunday is 1.
  if (repeat === 'week') return { type: WEEKLY, weekday: date.getDay() + 1, ...at };
  return { type: DATE, date, channelId: CHANNEL };
};

/** Everything is set again from scratch each time, so the phone can never remind someone about one they deleted. */
const setAll = async (notes: Note[]): Promise<void> => {
  const now = new Date();
  const waiting = notes
    .filter((note) => note.when && !hasGone(note.when, now) && (note.when.repeat || !isDone(note, now)))
    .sort((a, b) => `${a.when!.day}${a.when!.time}`.localeCompare(`${b.when!.day}${b.when!.time}`))
    .slice(0, MOST);
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (waiting.length === 0) return;
  await ready();
  for (const note of waiting)
    await Notifications.scheduleNotificationAsync({
      content: { title: note.text, body: 'A reminder from Everwell', sound: true },
      trigger: triggerFor(note),
    });
};

/** Keeps the phone's own reminders matching the list. Returns a way to stop. */
export const keepAlarms = (onOpen: () => void): (() => void) => {
  // With the app open, the app shows it. The phone only makes the sound.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: false,
      shouldShowList: false,
    }),
  });
  let last: Note[] | null = null;
  let turn: Promise<void> = Promise.resolve();
  const check = () => {
    const { notes } = getState();
    if (notes === last) return;
    last = notes;
    turn = turn.then(() => setAll(notes)).catch(() => {});
  };
  check();
  const stop = listenToState(check);
  const opened = Notifications.addNotificationResponseReceivedListener(onOpen);
  return () => {
    stop();
    opened.remove();
  };
};
