import * as Speech from 'expo-speech';
import { useSyncExternalStore } from 'react';
import { PREVIEW } from '../config';

/** Slower than normal speech, on purpose. 1 is the phone's usual speed. */
const RATE = 0.85;

interface PreviewVoice {
  speak(text: string, options: object): Promise<unknown>;
  stop(): void;
}

let speaking = false;
let turn = 0;
let previewVoice: PreviewVoice | null = null;
const listeners = new Set<() => void>();

const set = (value: boolean) => {
  speaking = value;
  for (const listener of listeners) listener();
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

/** Phones stop part-way through very long text, so it goes over a sentence or two at a time. */
export const inPieces = (text: string, most = 220): string[] => {
  const pieces: string[] = [];
  for (const sentence of text.match(/[^.!?\n]+[.!?]*/g) ?? []) {
    const last = pieces[pieces.length - 1];
    const clean = sentence.trim();
    if (!clean) continue;
    if (last && last.length + clean.length < most) pieces[pieces.length - 1] = `${last} ${clean}`;
    else pieces.push(clean);
  }
  return pieces;
};

const sayOne = (text: string): Promise<boolean> =>
  new Promise((resolve) => {
    Speech.speak(text, {
      language: 'en-GB',
      rate: RATE,
      onDone: () => resolve(true),
      onStopped: () => resolve(false),
      onError: () => resolve(false),
    });
  });

export const speak = async (text: string): Promise<void> => {
  stopSpeaking();
  const mine = ++turn;
  if (!text.trim()) return;
  set(true);
  if (previewVoice) {
    try {
      await previewVoice.speak(text, { rate: RATE, language: 'en' });
    } catch {
      // The words are on the screen too.
    }
  } else {
    for (const piece of inPieces(text)) {
      if (mine !== turn || !(await sayOne(piece))) break;
    }
  }
  if (mine === turn) set(false);
};

export const stopSpeaking = (): void => {
  turn++;
  previewVoice?.stop();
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
