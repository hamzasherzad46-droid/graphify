import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_VOICE_MS, peaksFrom, RecorderError, type RecorderState, type VoiceClip, type VoiceRecorder } from './shared';

/** Recordings are sent as 16 kHz mono 16-bit WAV: plenty for speech, about 1.9 MB a minute. */
const RATE = 16_000;

interface Session {
  stream: MediaStream;
  ctx: AudioContext;
  source: MediaStreamAudioSourceNode;
  node: ScriptProcessorNode;
  chunks: Float32Array[];
  samples: number;
  max: number;
  rms: number;
  levels: number[];
  timer: ReturnType<typeof setInterval>;
}

/**
 * Records from the browser's microphone. The samples are captured directly (not through
 * MediaRecorder, whose formats differ between browsers) and turned into a WAV file here.
 */
export function useVoiceRecorder(): VoiceRecorder {
  const [state, setState] = useState<RecorderState>('idle');
  const [elapsedMs, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const session = useRef<Session | null>(null);
  const ready = useRef<VoiceClip | null>(null);

  const teardown = useCallback(() => {
    const s = session.current;
    if (!s) return;
    session.current = null;
    clearInterval(s.timer);
    s.node.onaudioprocess = null;
    s.source.disconnect();
    s.node.disconnect();
    s.stream.getTracks().forEach((t) => t.stop());
    void s.ctx.close().catch(() => undefined);
  }, []);

  const finalize = useCallback((): VoiceClip | null => {
    const s = session.current;
    if (!s) return null;
    teardown();
    if (!s.samples) return null;
    const all = new Float32Array(s.samples);
    let at = 0;
    for (const c of s.chunks) {
      all.set(c, at);
      at += c.length;
    }
    const wav = encodeWav(all, s.ctx.sampleRate);
    const blob = new Blob([wav], { type: 'audio/wav' });
    const form = new FormData();
    form.append('voice', blob, 'voice.wav');
    return {
      form,
      durationMs: Math.round((s.samples / s.ctx.sampleRate) * 1000),
      uri: URL.createObjectURL(blob),
      peaks: peaksFrom(s.levels),
    };
  }, [teardown]);

  useEffect(() => teardown, [teardown]);

  const start = useCallback(async () => {
    if (session.current) return;
    ready.current = null;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new RecorderError('This browser can’t record audio.');
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err) {
      const name = (err as { name?: string }).name;
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        throw new RecorderError('Allow microphone access in your browser to record a voice message.');
      }
      if (name === 'NotFoundError') throw new RecorderError('No microphone was found.');
      throw new RecorderError('The microphone couldn’t be started.');
    }
    const ctx = new AudioContext();
    await ctx.resume().catch(() => undefined);
    const source = ctx.createMediaStreamSource(stream);
    // ScriptProcessorNode works in every browser without a separate worklet file.
    const node = ctx.createScriptProcessor(4096, 1, 1);
    const s: Session = {
      stream,
      ctx,
      source,
      node,
      chunks: [],
      samples: 0,
      max: Math.floor((MAX_VOICE_MS / 1000) * ctx.sampleRate),
      rms: 0,
      levels: [],
      timer: setInterval(() => {
        if (session.current !== s) return;
        const ms = (s.samples / ctx.sampleRate) * 1000;
        s.levels.push(s.rms);
        setElapsed(ms);
        setLevel(Math.min(1, s.rms * 4));
        if (s.samples >= s.max) {
          // The one-minute limit: stop and keep the recording for sending.
          ready.current = finalize();
          setState(ready.current ? 'ready' : 'idle');
        }
      }, 100),
    };
    node.onaudioprocess = (e) => {
      if (s.samples >= s.max) return;
      const input = e.inputBuffer.getChannelData(0);
      const take = Math.min(input.length, s.max - s.samples);
      s.chunks.push(input.slice(0, take));
      s.samples += take;
      let sum = 0;
      for (let i = 0; i < take; i++) sum += input[i]! * input[i]!;
      s.rms = Math.sqrt(sum / Math.max(1, take));
    };
    source.connect(node);
    // The node only runs while connected to an output; it writes silence.
    node.connect(ctx.destination);
    session.current = s;
    setElapsed(0);
    setLevel(0);
    setState('recording');
  }, [finalize]);

  const finish = useCallback(async () => {
    const clip = ready.current ?? finalize();
    ready.current = null;
    setState('idle');
    return clip;
  }, [finalize]);

  const cancel = useCallback(() => {
    teardown();
    if (ready.current) URL.revokeObjectURL(ready.current.uri);
    ready.current = null;
    setState('idle');
  }, [teardown]);

  return { state, elapsedMs, level, start, finish, cancel };
}

/** 16 kHz mono 16-bit WAV. Downsampling averages the samples each output sample covers. */
function encodeWav(input: Float32Array, from: number): ArrayBuffer {
  const ratio = from / RATE;
  const length = ratio >= 1 ? Math.floor(input.length / ratio) : input.length;
  const rate = ratio >= 1 ? RATE : from;
  const out = new ArrayBuffer(44 + length * 2);
  const v = new DataView(out);
  const text = (at: number, s: string) => [...s].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, length * 2, true);
  for (let i = 0; i < length; i++) {
    let sample: number;
    if (ratio >= 1) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = start; j < end; j++) sum += input[j]!;
      sample = sum / (end - start);
    } else {
      sample = input[i]!;
    }
    v.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(sample * 32767))), true);
  }
  return out;
}
