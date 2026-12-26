import { useSyncExternalStore } from 'react';
import type { ButtonKind } from '../ui/press';

/** Things on screen right now. Nothing here is ever saved. */
export interface DialogAction {
  label: string;
  kind?: ButtonKind;
  onPress?: () => void;
}

export interface Dialog {
  title: string;
  text?: string;
  /** Shown very large, such as a phone number. */
  big?: string;
  actions: DialogAction[];
}

export interface Live {
  /** What Read aloud says on this screen. */
  words: string;
  /** This screen is waiting for an answer, so a long pause may mean someone is stuck. */
  waiting: boolean;
  dialog: Dialog | null;
  /** A line above the bottom bar, with one button, such as Undo. */
  notice: { text: string; label?: string; run?: () => void; at: number } | null;
}

let live: Live = { words: '', waiting: false, dialog: null, notice: null };
const listeners = new Set<() => void>();
const hits = new Set<() => void>();

export const getLive = (): Live => live;

export const setLive = (change: Partial<Live>): void => {
  live = { ...live, ...change };
  for (const listener of listeners) listener();
};

export const useLive = <T>(select: (live: Live) => T): T =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => select(live),
    () => select(live),
  );

/** A touch landed on something that does something. */
export const noteHit = (): void => {
  for (const hit of hits) hit();
};

export const onHit = (hit: () => void): (() => void) => {
  hits.add(hit);
  return () => {
    hits.delete(hit);
  };
};

export const showDialog = (dialog: Dialog): void => setLive({ dialog });
export const closeDialog = (): void => setLive({ dialog: null });

/** Stays until someone presses it, closes it or moves to another screen. Nothing times out. */
export const offerUndo = (text: string, run: () => void): void =>
  setLive({ notice: { text, label: 'Undo', run, at: Date.now() } });

export const showNotice = (text: string): void => setLive({ notice: { text, at: Date.now() } });

/** Moving to another screen clears the line, unless that move is what caused it. */
export const clearOldNotice = (): void => {
  if (live.notice && Date.now() - live.notice.at > 1000) setLive({ notice: null });
};
