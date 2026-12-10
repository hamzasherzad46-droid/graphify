/**
 * Only one thing plays at a time in the app: a voice message, or a song preview. Whatever starts
 * playing claims playback, which pauses whatever was playing before.
 */
interface Pausable {
  pause(): void;
}

let current: Pausable | null = null;

export function claimPlayback(next: Pausable): void {
  if (current && current !== next) current.pause();
  current = next;
}

export function releasePlayback(owner: Pausable): void {
  if (current === owner) current = null;
}
