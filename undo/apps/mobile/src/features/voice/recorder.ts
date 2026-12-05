import { useCallback, useEffect, useRef, useState } from 'react';
import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioStream } from 'expo-audio';
import { MAX_VOICE_MS, peaksFrom, RecorderError, type RecorderState, type VoiceClip, type VoiceRecorder } from './shared';

/**
 * Records on iOS and Android: expo-audio captures 16 kHz mono 16-bit PCM and writes it to a WAV
 * file (the browser version is recorder.web.ts).
 */
export function useVoiceRecorder(): VoiceRecorder {
  const [state, setState] = useState<RecorderState>('idle');
  const [elapsedMs, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const rms = useRef(0);
  const levels = useRef<number[]>([]);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const active = useRef(false);
  const ready = useRef<VoiceClip | null>(null);

  const { stream } = useAudioStream({
    sampleRate: 16_000,
    channels: 1,
    encoding: 'int16',
    onBuffer: (b) => {
      const samples = new Int16Array(b.data);
      let sum = 0;
      for (let i = 0; i < samples.length; i++) sum += (samples[i]! / 32768) ** 2;
      rms.current = Math.sqrt(sum / Math.max(1, samples.length));
    },
  });

  const stopTimer = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };

  const finalize = useCallback(async (): Promise<VoiceClip | null> => {
    if (!active.current) return null;
    active.current = false;
    stopTimer();
    try {
      const result = await stream.stopFileRecordingAsync();
      const form = new FormData();
      form.append('voice', { uri: result.uri, name: 'voice.wav', type: 'audio/wav' } as unknown as Blob);
      return { form, durationMs: Math.round(result.duration * 1000), uri: result.uri, peaks: peaksFrom(levels.current) };
    } catch {
      return null;
    } finally {
      stream.stop();
      await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
    }
  }, [stream]);

  useEffect(
    () => () => {
      stopTimer();
      if (active.current) {
        active.current = false;
        stream.stop();
      }
    },
    [stream],
  );

  const start = useCallback(async () => {
    if (active.current) return;
    ready.current = null;
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) throw new RecorderError('Allow microphone access in Settings to record a voice message.');
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await stream.start();
      await stream.startFileRecordingAsync({ format: 'wav' });
    } catch {
      stream.stop();
      throw new RecorderError('The microphone couldn’t be started.');
    }
    active.current = true;
    levels.current = [];
    startedAt.current = Date.now();
    setElapsed(0);
    setLevel(0);
    setState('recording');
    timer.current = setInterval(() => {
      const ms = Date.now() - startedAt.current;
      levels.current.push(rms.current);
      setElapsed(Math.min(ms, MAX_VOICE_MS));
      setLevel(Math.min(1, rms.current * 4));
      if (ms >= MAX_VOICE_MS) {
        void finalize().then((clip) => {
          ready.current = clip;
          setState(clip ? 'ready' : 'idle');
        });
      }
    }, 100);
  }, [stream, finalize]);

  const finish = useCallback(async () => {
    const clip = ready.current ?? (await finalize());
    ready.current = null;
    setState('idle');
    return clip;
  }, [finalize]);

  const cancel = useCallback(() => {
    ready.current = null;
    void finalize();
    setState('idle');
  }, [finalize]);

  return { state, elapsedMs, level, start, finish, cancel };
}
