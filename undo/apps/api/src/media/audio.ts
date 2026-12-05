import { createHash } from 'node:crypto';
import { HttpError } from '../errors';

/** Stored voice messages: 16 kHz, mono, 16-bit PCM WAV (about 1.9 MB a minute). */
export const VOICE_SAMPLE_RATE = 16_000;
export const VOICE_MAX_MS = 60_000;
export const VOICE_MIN_MS = 500;
/** Bars in the waveform shown by the player. */
export const VOICE_PEAKS = 48;
/**
 * Largest upload accepted. The apps send 16 kHz mono, but a device may record at its own rate:
 * a minute of 48 kHz stereo 16-bit audio is about 11.5 MB.
 */
export const MAX_VOICE_UPLOAD_BYTES = 12 * 1024 * 1024;
/** A little over the limit is cut to 60 seconds (a stop tap can land late); more is refused. */
const OVERRUN_MS = 1_500;

export interface ProcessedVoice {
  wav: Buffer;
  durationMs: number;
  peaks: number[];
  sha256: Buffer;
}

const invalid = () => new HttpError(400, 'voice_invalid', 'That recording couldn’t be read. Please try again.');

interface WavFormat {
  format: 'pcm16' | 'float32';
  channels: number;
  sampleRate: number;
}

/** Reads a RIFF/WAVE file's format and sample data. Throws voice_invalid for anything else. */
function readWav(buf: Buffer): { fmt: WavFormat; data: Buffer } {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw invalid();
  let fmt: WavFormat | null = null;
  let data: Buffer | null = null;
  let at = 12;
  while (at + 8 <= buf.length) {
    const id = buf.toString('ascii', at, at + 4);
    const size = buf.readUInt32LE(at + 4);
    const start = at + 8;
    // A recorder that was cut off may leave the data size at 0 or unset: use what is there.
    const end = id === 'data' && (size === 0 || size === 0xffffffff) ? buf.length : Math.min(buf.length, start + size);
    if (id === 'fmt ') {
      if (end - start < 16) throw invalid();
      let tag = buf.readUInt16LE(start);
      const channels = buf.readUInt16LE(start + 2);
      const sampleRate = buf.readUInt32LE(start + 4);
      const bits = buf.readUInt16LE(start + 14);
      // WAVE_FORMAT_EXTENSIBLE: the real format is the first two bytes of the sub-format GUID.
      if (tag === 0xfffe && end - start >= 26) tag = buf.readUInt16LE(start + 24);
      const format = tag === 1 && bits === 16 ? 'pcm16' : tag === 3 && bits === 32 ? 'float32' : null;
      if (!format) throw new HttpError(415, 'voice_unsupported', 'Voice messages must be 16-bit or 32-bit float WAV audio.');
      if (channels < 1 || channels > 2 || sampleRate < 8_000 || sampleRate > 96_000) {
        throw new HttpError(415, 'voice_unsupported', 'Voice messages must be mono or stereo, recorded at 8–96 kHz.');
      }
      fmt = { format, channels, sampleRate };
    } else if (id === 'data') {
      data = buf.subarray(start, end);
      break;
    }
    at = start + size + (size % 2);
  }
  if (!fmt || !data) throw invalid();
  return { fmt, data };
}

/** Mono samples between -1 and 1 (stereo is averaged). */
function toMono(fmt: WavFormat, data: Buffer): Float32Array {
  const bytes = fmt.format === 'pcm16' ? 2 : 4;
  const frames = Math.floor(data.length / (bytes * fmt.channels));
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let ch = 0; ch < fmt.channels; ch++) {
      const offset = (i * fmt.channels + ch) * bytes;
      const v = fmt.format === 'pcm16' ? data.readInt16LE(offset) / 32768 : data.readFloatLE(offset);
      sum += Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
    }
    out[i] = sum / fmt.channels;
  }
  return out;
}

/**
 * Converts to 16 kHz. Going down, each output sample is the average of the input samples it
 * covers (a simple low-pass filter, enough for speech); going up, it is interpolated.
 */
function resample(input: Float32Array, from: number): Float32Array {
  if (from === VOICE_SAMPLE_RATE) return input;
  const ratio = from / VOICE_SAMPLE_RATE;
  const length = Math.floor(input.length / ratio);
  const out = new Float32Array(length);
  if (ratio > 1) {
    for (let i = 0; i < length; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = start; j < end; j++) sum += input[j]!;
      out[i] = sum / (end - start);
    }
  } else {
    for (let i = 0; i < length; i++) {
      const p = i * ratio;
      const j = Math.floor(p);
      const next = input[Math.min(j + 1, input.length - 1)]!;
      out[i] = input[j]! + (next - input[j]!) * (p - j);
    }
  }
  return out;
}

/** Root-mean-square loudness of equal slices, scaled so the loudest slice is 100. */
function peaksOf(samples: Float32Array): number[] {
  const rms: number[] = [];
  for (let b = 0; b < VOICE_PEAKS; b++) {
    const start = Math.floor((b * samples.length) / VOICE_PEAKS);
    const end = Math.max(start + 1, Math.floor(((b + 1) * samples.length) / VOICE_PEAKS));
    let sum = 0;
    for (let i = start; i < end; i++) sum += samples[i]! * samples[i]!;
    rms.push(Math.sqrt(sum / (end - start)));
  }
  const max = Math.max(...rms);
  return rms.map((v) => (max > 0 ? Math.round((v / max) * 100) : 0));
}

function wavFile(samples: Int16Array): Buffer {
  const header = Buffer.alloc(44);
  const dataBytes = samples.length * 2;
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(VOICE_SAMPLE_RATE, 24);
  header.writeUInt32LE(VOICE_SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataBytes, 40);
  const body = Buffer.alloc(dataBytes);
  for (let i = 0; i < samples.length; i++) body.writeInt16LE(samples[i]!, i * 2);
  return Buffer.concat([header, body]);
}

/**
 * Checks an uploaded WAV recording and writes a new file from its samples alone (16 kHz mono
 * 16-bit), so no other chunk or metadata from the upload is ever stored or served.
 */
export function processVoice(upload: Buffer): ProcessedVoice {
  const { fmt, data } = readWav(upload);
  let samples = resample(toMono(fmt, data), fmt.sampleRate);
  const durationMs = Math.round((samples.length / VOICE_SAMPLE_RATE) * 1000);
  if (durationMs < VOICE_MIN_MS) throw new HttpError(400, 'voice_too_short', 'Hold on a little longer: voice messages need at least half a second.');
  if (durationMs > VOICE_MAX_MS + OVERRUN_MS) throw new HttpError(400, 'voice_too_long', 'Voice messages can be up to a minute long.');
  if (samples.length > (VOICE_MAX_MS / 1000) * VOICE_SAMPLE_RATE) samples = samples.subarray(0, (VOICE_MAX_MS / 1000) * VOICE_SAMPLE_RATE);

  const pcm = new Int16Array(samples.length);
  let loudest = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = Math.round(samples[i]! * 32767);
    pcm[i] = v;
    loudest = Math.max(loudest, Math.abs(v));
  }
  // Digital silence is almost always a muted or blocked microphone.
  if (loudest <= 4) throw new HttpError(400, 'voice_silent', 'We couldn’t hear anything. Check your microphone and try again.');
  const wav = wavFile(pcm);
  return {
    wav,
    durationMs: Math.min(durationMs, VOICE_MAX_MS),
    peaks: peaksOf(samples),
    sha256: createHash('sha256').update(wav).digest(),
  };
}

/** Parses a single-range `Range: bytes=…` header against a file size. Null means serve it all. */
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | 'unsatisfiable' | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start: number;
  let end: number;
  if (m[1] === '') {
    // The last N bytes.
    const n = Number(m[2]);
    if (n === 0) return 'unsatisfiable';
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end) return 'unsatisfiable';
  return { start, end };
}
