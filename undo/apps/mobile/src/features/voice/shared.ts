/** Voice messages: what the recorders on each platform have in common. */

export const MAX_VOICE_MS = 60_000;
export const MIN_VOICE_MS = 500;

export type RecorderState = 'idle' | 'recording' | 'ready';

export interface VoiceClip {
  /** Ready to upload: the WAV recording in the "voice" field. */
  form: FormData;
  durationMs: number;
  /** A local link to the recording, to play it back while it uploads. */
  uri: string;
  /** Loudness while recording, 0 to 100, for the waveform. */
  peaks: number[];
}

export interface VoiceRecorder {
  /** 'ready' means the one-minute limit stopped the recording; finish() returns it. */
  state: RecorderState;
  elapsedMs: number;
  /** Current loudness, 0 to 1. */
  level: number;
  /** Throws RecorderError with a message for the member. */
  start(): Promise<void>;
  /** Stops recording and returns the clip (null if nothing was recorded). */
  finish(): Promise<VoiceClip | null>;
  /** Stops recording and throws it away. */
  cancel(): void;
}

export class RecorderError extends Error {}

/** Turns loudness samples taken while recording into a fixed number of bars from 0 to 100. */
export function peaksFrom(levels: number[], bars = 48): number[] {
  if (!levels.length) return [];
  const out: number[] = [];
  for (let b = 0; b < bars; b++) {
    const start = Math.floor((b * levels.length) / bars);
    const end = Math.max(start + 1, Math.floor(((b + 1) * levels.length) / bars));
    out.push(Math.max(...levels.slice(start, Math.min(end, levels.length)), 0));
  }
  const max = Math.max(...out);
  return out.map((v) => (max > 0 ? Math.round((v / max) * 100) : 0));
}

/** "0:07", "1:00". */
export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** "7 seconds", "1 minute". */
export function spokenLength(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s === 60) return '1 minute';
  return `${s} second${s === 1 ? '' : 's'}`;
}
