import * as Speech from 'expo-speech';
import { useSyncExternalStore } from 'react';
import { PREVIEW } from '../config';
import { pickVoice } from './voices';

/** Calm enough to nod off to: slow, a little deep, and a breath between thoughts. 1 is the phone's usual. */
const RATE = 0.8;
const PITCH = 0.92;
const BREATH = 400;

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

/** Finds the voice to use. Until it has, or if there isn't one, the phone's usual British voice speaks. */
export const chooseVoice = async (): Promise<void> => {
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
      voice: phoneVoice,
      rate: RATE,
      pitch: PITCH,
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
  const pieces = inPieces(text);
  if (previewVoice) {
    try {
      const lines = pieces.map((piece) => ({ text: piece, gapBeforeMs: BREATH }));
      await previewVoice.speak(lines, { voice: PREVIEW_VOICE, rate: RATE, language: 'en' });
    } catch {
      // The words are on the screen too.
    }
  } else {
    for (const [index, piece] of pieces.entries()) {
      if (index) await new Promise((resolve) => setTimeout(resolve, BREATH));
      if (mine !== turn || !(await sayOne(piece))) break;
    }
  }
  if (mine === turn) set(false);
};

export const stopSpeaking = (): void => {
  turn++;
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
