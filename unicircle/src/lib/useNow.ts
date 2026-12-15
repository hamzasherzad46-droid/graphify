/** A clock that ticks on the minute, shared by every screen, so countdowns and "Now" stay true. */
import { useSyncExternalStore } from 'react';

let now = new Date();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function tick() {
  now = new Date();
  listeners.forEach((l) => l());
  timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
}

function subscribe(l: () => void) {
  listeners.add(l);
  if (!timer) {
    now = new Date();
    timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
  }
  return () => {
    listeners.delete(l);
    if (!listeners.size && timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
}

export const useNow = () => useSyncExternalStore(subscribe, () => now, () => now);
