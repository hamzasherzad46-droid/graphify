import { useSyncExternalStore } from 'react';
import type { AiFailure, Turn } from '../../supabase/functions/_shared/contract';
import { ai } from '../ai/client';
import { AiError } from '../ai/failures';
import { answer, answerHere, type Reply } from '../ai/route';
import { PREVIEW } from '../config';
import { isLocked } from '../nav/nav';
import { listen, type ListenProblem } from '../voice/listen';
import { stopSpeaking } from '../voice/speak';
import { getState } from './store';

export type AskReply = Reply | { kind: 'failed'; why: AiFailure } | { kind: 'locked' };

export interface AskState {
  phase: 'idle' | 'listening' | 'thinking' | 'done';
  said: string;
  reply: AskReply | null;
  problem: ListenProblem | null;
}

const IDLE: AskState = { phase: 'idle', said: '', reply: null, problem: null };

let state: AskState = IDLE;
let history: Turn[] = [];
let halt: (() => void) | null = null;
let turn = 0;
const listeners = new Set<() => void>();

const set = (change: Partial<AskState>) => {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
};

export const useAsk = (): AskState =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => state,
    () => state,
  );

export const isListening = (): boolean => state.phase === 'listening';

/** Works out a reply. Safety rules and saved notes work without the internet or a subscription. */
export const ask = async (said: string): Promise<void> => {
  const mine = ++turn;
  const { notes, device } = getState();
  const context = { notes, device, history, preview: PREVIEW };
  set({ phase: 'thinking', said, reply: null, problem: null });
  let reply: AskReply;
  try {
    const here = answerHere(said, context);
    reply = here ?? (isLocked('ShowMe') ? { kind: 'locked' } : await answer(said, context, ai));
  } catch (error) {
    reply = { kind: 'failed', why: error instanceof AiError ? error.why : 'failed' };
  }
  if (mine !== turn) return;
  if (reply.kind === 'answer')
    history = [...history, { who: 'person' as const, text: said }, { who: 'app' as const, text: reply.answer }].slice(-8);
  set({ phase: 'done', reply });
};

export const startAsking = (): void => {
  stopSpeaking();
  turn++;
  set({ phase: 'listening', said: '', reply: null, problem: null });
  halt = listen({
    onWords: (said) => {
      if (state.phase === 'listening') set({ said });
    },
    onEnd: (problem) => {
      halt = null;
      if (state.phase !== 'listening') return;
      if (problem || !state.said.trim()) set({ phase: 'idle', problem: problem ?? 'nothing-heard' });
      else void ask(state.said);
    },
  });
};

export const finishAsking = (): void => halt?.();

/** Stops listening without treating what was heard as a question. */
export const typeInstead = (): void => {
  const stop = halt;
  halt = null;
  set({ phase: 'idle', problem: null });
  stop?.();
};

/** Forgets the conversation. Called when the Ask screen closes. */
export const clearAsk = (): void => {
  turn++;
  const stop = halt;
  halt = null;
  history = [];
  state = IDLE;
  stop?.();
  set(IDLE);
};
