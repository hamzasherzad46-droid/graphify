import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { emptyState, keepable, type State } from './types';

const KEY = 'everwell/1';

let state: State = emptyState();
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

const announce = () => {
  for (const listener of listeners) listener();
};

const save = async () => {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(keepable(state)));
  } catch {
    // A full or blocked store must never stop someone using the app.
  }
};

export const getState = (): State => state;

export const setState = (change: Partial<State> | ((now: State) => Partial<State>)): void => {
  state = { ...state, ...(typeof change === 'function' ? change(state) : change) };
  announce();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 150);
};

/** Saves straight away, for when the app is about to be put away. */
export const saveNow = async (): Promise<void> => {
  clearTimeout(saveTimer);
  await save();
};

export const listenToState = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useApp = <T>(select: (state: State) => T): T =>
  useSyncExternalStore(
    listenToState,
    () => select(state),
    () => select(state),
  );

/** Fills in anything an older version of the app didn't save. */
export const restore = (saved: unknown): State => {
  const empty = emptyState();
  if (typeof saved !== 'object' || saved === null) return empty;
  const input = saved as Partial<State>;
  return {
    ...empty,
    ...input,
    version: 1,
    health: { ...empty.health, ...input.health },
    backup: { ...empty.backup, ...input.backup },
  };
};

export const load = async (): Promise<void> => {
  try {
    const saved = await AsyncStorage.getItem(KEY);
    if (saved) state = restore(JSON.parse(saved));
  } catch {
    state = emptyState();
  }
  announce();
};

export const replaceState = (next: State): void => {
  state = next;
  announce();
  void saveNow();
};

/** Wipes everything this phone has kept. */
export const eraseState = async (): Promise<void> => {
  clearTimeout(saveTimer);
  state = emptyState();
  announce();
  try {
    await AsyncStorage.clear();
  } catch {
    await save();
  }
};
