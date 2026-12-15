/**
 * A short confirmation banner ("Class added") shown at the top of any screen,
 * plus the id of something just created so its screen can point it out.
 */
import { useSyncExternalStore } from 'react';
import { playAddSound } from './sound';

export interface Toast {
  id: number;
  title: string;
  body?: string;
  /** Icon for anything that isn't a success, e.g. 'trash-outline' for a deletion. */
  icon?: string;
  action?: { label: string; onPress: () => void };
}

let current: Toast | null = null;
let justAdded: { id: string; at: number } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function showToast(t: Omit<Toast, 'id'> & { quiet?: boolean }, ms = 5000) {
  if (!t.quiet) playAddSound();
  current = { ...t, id: Date.now() };
  if (timer) clearTimeout(timer);
  timer = setTimeout(hideToast, ms);
  emit();
}

export function hideToast() {
  current = null;
  emit();
}

/** Marks something as just created; screens can highlight it for a few seconds. */
export function markAdded(id: string) {
  justAdded = { id, at: Date.now() };
  emit();
}

export const useToast = () => useSyncExternalStore(subscribe, () => current, () => current);
export const useJustAdded = () => useSyncExternalStore(subscribe, () => justAdded, () => justAdded);
