import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio';
import { SONG_PREVIEW_MS } from '@undo/shared';
import { claimPlayback, releasePlayback } from '../audio/exclusive';

/**
 * Song previews: Apple's own clip, streamed from Apple and stopped after ten seconds. One player
 * is shared by every song in the app, so only one preview plays at a time (and it pauses any voice
 * message that was playing).
 */
export interface PreviewState {
  /** The preview link playing or loading, or null when nothing is. */
  url: string | null;
  /** 0 to 1 through the ten seconds. */
  progress: number;
  /** Waiting for Apple's clip to start. */
  loading: boolean;
  /** The last preview that couldn't be played. */
  failedUrl: string | null;
}

/** Waiting longer than this for a clip to start counts as a failure. */
const START_TIMEOUT_MS = 12_000;

let state: PreviewState = { url: null, progress: 0, loading: false, failedUrl: null };
const listeners = new Set<() => void>();
let player: AudioPlayer | null = null;
let startTimer: ReturnType<typeof setTimeout> | null = null;

function set(next: Partial<PreviewState>) {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

function clearStartTimer() {
  if (startTimer) clearTimeout(startTimer);
  startTimer = null;
}

const owner = { pause: () => stopPreview() };

function onStatus(s: AudioStatus) {
  if (!state.url) return;
  const ms = s.currentTime * 1000;
  if (s.didJustFinish || ms >= SONG_PREVIEW_MS) {
    stopPreview();
    return;
  }
  if (s.playing) clearStartTimer();
  set({ progress: Math.min(1, ms / SONG_PREVIEW_MS), loading: !s.playing || s.isBuffering });
}

function ensurePlayer(): AudioPlayer {
  if (!player) {
    player = createAudioPlayer(null, { updateInterval: 200 });
    player.addListener('playbackStatusUpdate', onStatus);
  }
  return player;
}

export function playPreview(url: string): void {
  const p = ensurePlayer();
  claimPlayback(owner);
  if (Platform.OS !== 'web') void setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => undefined);
  clearStartTimer();
  set({ url, progress: 0, loading: true, failedUrl: null });
  try {
    p.replace({ uri: url });
    p.play();
  } catch {
    stopPreview(url);
    return;
  }
  startTimer = setTimeout(() => {
    if (state.url === url && state.loading && state.progress === 0) stopPreview(url);
  }, START_TIMEOUT_MS);
}

/** Stops whatever preview is playing. With `failed`, remembers that this one couldn't be played. */
export function stopPreview(failed?: string): void {
  clearStartTimer();
  try {
    player?.pause();
  } catch {
    // Nothing loaded yet.
  }
  releasePlayback(owner);
  if (state.url !== null || failed) set({ url: null, progress: 0, loading: false, failedUrl: failed ?? null });
}

/** The preview link playing or loading right now, if any. */
export function currentPreviewUrl(): string | null {
  return state.url;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePreview(): PreviewState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}
