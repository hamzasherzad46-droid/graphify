import { Platform } from 'react-native';
import { PREVIEW } from '../config';

export type ListenProblem = 'not-allowed' | 'not-available' | 'nothing-heard';

export interface Listener {
  /** Called as words arrive. Shown on screen, never saved until someone says it's right. */
  onWords(words: string): void;
  onEnd(problem?: ListenProblem): void;
}

type Stop = () => void;

interface PreviewDictation {
  start(): Promise<unknown>;
  stop(): Promise<unknown>;
  onPartial(listener: (text: string) => void): () => void;
  onFinal(listener: (text: string) => void): () => void;
  onState?(listener: (now: { state: string; reason?: string }) => void): () => void;
}

let previewDictation: PreviewDictation | null = null;

export const preparePreviewListening = async (): Promise<void> => {
  const host = (globalThis as { claude?: { use(name: string): unknown } }).claude;
  if (!PREVIEW || !host) return;
  try {
    previewDictation = (await host.use('dictation')) as PreviewDictation | null;
  } catch {
    previewDictation = null;
  }
};

const text = (value: unknown): string =>
  typeof value === 'string' ? value : ((value as { text?: string } | null)?.text ?? '');

const listenInPreview = (dictation: PreviewDictation, { onWords, onEnd }: Listener): Stop => {
  let settled = '';
  let ended = false;
  const off = [
    dictation.onPartial((part) => onWords(`${settled} ${text(part)}`.trim())),
    dictation.onFinal((part) => {
      settled = `${settled} ${text(part)}`.trim();
      onWords(settled);
    }),
    dictation.onState?.(({ state, reason }) => {
      // Stopped from outside the page, such as by switching tabs.
      if (state === 'idle' && reason !== 'stopped') end(settled ? undefined : 'nothing-heard');
    }),
  ];
  const end = (problem?: ListenProblem) => {
    if (ended) return;
    ended = true;
    for (const remove of off) remove?.();
    onEnd(problem);
  };
  dictation.start().catch((error: { code?: string }) =>
    end(/denied|not_granted|not_allowed/.test(error?.code ?? '') ? 'not-allowed' : 'not-available'),
  );
  return () => {
    const finish = () => end(settled ? undefined : 'nothing-heard');
    // Waits for the last words, but not for ever.
    setTimeout(finish, 4000);
    dictation.stop().then(finish, finish);
  };
};

type SpeechModule = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;

/** Missing in Expo Go and some browsers. Typing always works, so that must not break anything. */
const speechModule = (): SpeechModule | null => {
  try {
    const { ExpoSpeechRecognitionModule } =
      require('expo-speech-recognition') as typeof import('expo-speech-recognition');
    return ExpoSpeechRecognitionModule.isRecognitionAvailable() ? ExpoSpeechRecognitionModule : null;
  } catch {
    return null;
  }
};

export const canListen = (): boolean => previewDictation !== null || speechModule() !== null;

/** Starts listening and returns a way to stop. Stops by itself after a pause. */
export const listen = (listener: Listener): Stop => {
  if (previewDictation) return listenInPreview(previewDictation, listener);
  const speech = speechModule();
  if (!speech) {
    listener.onEnd('not-available');
    return () => {};
  }

  let heard = '';
  let problem: ListenProblem | undefined;
  let ended = false;
  let stopped = false;
  // Some devices accept the request and then never say anything more.
  let noReply: ReturnType<typeof setTimeout> | undefined;
  const giveUpAfter = (time: number, why: ListenProblem) => {
    clearTimeout(noReply);
    noReply = setTimeout(() => {
      problem ??= why;
      end();
    }, time);
  };
  const subscriptions = [
    speech.addListener('start', () => clearTimeout(noReply)),
    speech.addListener('result', (event) => {
      heard = event.results[0]?.transcript ?? heard;
      listener.onWords(heard);
    }),
    speech.addListener('error', (event) => {
      if (event.error === 'aborted') return;
      problem =
        event.error === 'not-allowed'
          ? 'not-allowed'
          : event.error === 'no-speech' || event.error === 'speech-timeout'
            ? 'nothing-heard'
            : 'not-available';
    }),
    speech.addListener('end', () => end()),
  ];
  const end = () => {
    if (ended) return;
    ended = true;
    clearTimeout(noReply);
    for (const subscription of subscriptions) subscription.remove();
    listener.onEnd(heard ? undefined : (problem ?? 'nothing-heard'));
  };

  speech
    .requestPermissionsAsync()
    .then(({ granted }) => {
      if (!granted) {
        problem = 'not-allowed';
        end();
      } else if (stopped) end();
      else {
        giveUpAfter(5000, 'not-available');
        speech.start({
          lang: 'en-GB',
          interimResults: true,
          addsPunctuation: Platform.OS === 'ios',
          requiresOnDeviceRecognition: false,
        });
      }
    })
    .catch(() => {
      problem = 'not-available';
      end();
    });

  return () => {
    stopped = true;
    giveUpAfter(1500, 'nothing-heard');
    try {
      speech.stop();
    } catch {
      end();
    }
  };
};

export const LISTEN_PROBLEMS: Record<ListenProblem, string> = {
  'not-allowed': 'We can’t hear you. The microphone is switched off for Everwell in your phone’s Settings. You can type instead.',
  'not-available': 'Speaking doesn’t work on this device. You can type instead.',
  'nothing-heard': 'We didn’t hear anything. Try again, a little closer to the phone.',
};
