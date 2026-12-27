import * as Speech from 'expo-speech';
import { useSyncExternalStore } from 'react';
import { PREVIEW } from '../config';
import { turns } from './lines';
import { clips } from './pack';
import { load, playClip, stopClip, wake } from './player';
import { pickVoice } from './voices';

/** Calm enough to nod off to: slow, a little deep, and a breath between thoughts. 1 is the phone's usual. */
const RATE = 0.8;
const PITCH = 0.92;
const BREATH = 400;
const COMMA = 150;

/** The preview's own warm, unhurried British man. */
const PREVIEW_VOICE = 'buttery';

interface PreviewVoice {
  speak(lines: object[], options: object): Promise<unknown>;
  stop(): Promise<void>;
}

let speaking = false;
let turn = 0;
let previewVoice: PreviewVoice | null = null;
let phoneVoice: string | undefined;
const listeners = new Set<() => void>();

const set = (value: boolean) => {
  speaking = value;
  for (const listener of listeners) listener();
};

/**
 * Gets the first recordings ready, and finds a voice on the phone for words we haven't recorded.
 * Until it has, or if there isn't one, that's the phone's usual British voice.
 */
export const chooseVoice = async (): Promise<void> => {
  load(0).catch(() => {});
  try {
    phoneVoice = pickVoice(await Speech.getAvailableVoicesAsync());
  } catch {
    phoneVoice = undefined;
  }
};

/** The web preview borrows the page's own voice where the browser has none. */
export const preparePreviewVoice = async (): Promise<void> => {
  const host = (globalThis as { claude?: { use(name: string): unknown } }).claude;
  if (!PREVIEW || !host) return;
  try {
    previewVoice = (await host.use('tts')) as PreviewVoice;
  } catch {
    previewVoice = null;
  }
};

/** The phone's voice, or the preview's. True once it has been heard to the end. */
const sayOne = async (text: string): Promise<boolean> => {
  if (previewVoice) {
    try {
      await previewVoice.speak([{ text }], { voice: PREVIEW_VOICE, rate: RATE, language: 'en' });
      return true;
    } catch {
      // The words are on the screen too.
      return false;
    }
  }
  return new Promise((resolve) => {
    Speech.speak(text, {
      language: 'en-GB',
      voice: phoneVoice,
      rate: RATE,
      pitch: PITCH,
      onDone: () => resolve(true),
      onStopped: () => resolve(false),
      onError: () => resolve(false),
    });
  });
};

export const speak = async (text: string): Promise<void> => {
  stopSpeaking();
  const mine = ++turn;
  if (!text.trim()) return;
  set(true);
  wake();
  const lines = turns(text, clips);
  for (const { clip } of lines) if (clip) load(clip[0]).catch(() => {});
  for (const [index, { line, clip, near }] of lines.entries()) {
    if (index) await new Promise((resolve) => setTimeout(resolve, near ? COMMA : BREATH));
    if (mine !== turn) return;
    const heard = clip ? await playClip(clip).catch(() => mine === turn && sayOne(line)) : await sayOne(line);
    if (!heard) break;
  }
  if (mine === turn) set(false);
};

export const stopSpeaking = (): void => {
  turn++;
  stopClip();
  previewVoice?.stop().catch(() => {});
  void Speech.stop();
  if (speaking) set(false);
};

export const useSpeaking = (): boolean =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => speaking,
    () => speaking,
  );
