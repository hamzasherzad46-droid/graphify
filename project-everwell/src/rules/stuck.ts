/** Offers help when someone looks stuck. Nothing times out and nothing is taken away. */
export const STUCK = {
  /** Taps that hit nothing, within `tapWindow`. */
  taps: 4,
  tapWindow: 10_000,
  /** A long pause on a screen that is waiting for an answer. */
  pause: 60_000,
} as const;

export interface Watch {
  misses: number[];
  lastTouch: number;
  offered: boolean;
}

export const startWatch = (now: number): Watch => ({ misses: [], lastTouch: now, offered: false });

export const tapped = (watch: Watch, hitSomething: boolean, now: number): Watch => ({
  ...watch,
  lastTouch: now,
  misses: hitSomething ? [] : [...watch.misses, now].filter((at) => now - at <= STUCK.tapWindow),
});

/** `waiting` is false during exercises and reading, where a long pause is normal. */
export const seemsStuck = (watch: Watch, waiting: boolean, now: number): boolean => {
  if (watch.offered) return false;
  return watch.misses.length >= STUCK.taps || (waiting && now - watch.lastTouch >= STUCK.pause);
};
