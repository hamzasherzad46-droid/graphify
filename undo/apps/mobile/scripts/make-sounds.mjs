// Generates the Discovery Wheel's two sounds from scratch (no samples, no licences needed):
//   assets/sounds/tick.wav    a soft wooden tick as the pointer passes each slice
//   assets/sounds/reveal.wav  a warm two-note chime when the wheel settles
// Deliberately not casino-like: no bells, coins, fanfares or rising "jackpot" jingles.
// Run with: node scripts/make-sounds.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 44100;
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sounds');

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), i * 2));
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

// Deterministic noise so the files are identical on every run.
let seed = 7;
const noise = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 30) - 1;

function tick() {
  const n = Math.round(RATE * 0.035);
  const out = new Float32Array(n);
  let low = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    // A short resonant body (two damped partials) and a tiny filtered-noise transient.
    const body = 0.55 * Math.sin(2 * Math.PI * 1850 * t) * Math.exp(-t * 260) + 0.25 * Math.sin(2 * Math.PI * 3100 * t) * Math.exp(-t * 420);
    low += 0.35 * (noise() - low);
    const click = low * Math.exp(-t * 900);
    out[i] = 0.42 * (body + 0.6 * click);
  }
  return out;
}

function reveal() {
  const n = Math.round(RATE * 1.6);
  const out = new Float32Array(n);
  // Two notes a fifth apart (E5 then B5), each a soft sine with gentle overtones.
  const notes = [
    { f: 659.25, start: 0, amp: 0.34 },
    { f: 987.77, start: 0.11, amp: 0.3 },
  ];
  for (const { f, start, amp } of notes) {
    for (let i = Math.round(start * RATE); i < n; i++) {
      const t = i / RATE - start;
      const attack = Math.min(1, t / 0.012);
      const env = attack * Math.exp(-t * 3.2);
      const tone = Math.sin(2 * Math.PI * f * t) + 0.18 * Math.sin(2 * Math.PI * 2 * f * t) * Math.exp(-t * 6) + 0.06 * Math.sin(2 * Math.PI * 3 * f * t) * Math.exp(-t * 9);
      out[i] += amp * env * tone;
    }
  }
  // Two quiet early reflections for a little space.
  const wet = Float32Array.from(out);
  for (const [delay, gain] of [
    [0.083, 0.18],
    [0.157, 0.1],
  ]) {
    const d = Math.round(delay * RATE);
    for (let i = d; i < n; i++) wet[i] += gain * out[i - d];
  }
  // Fade the last 80 ms to silence.
  const fade = Math.round(0.08 * RATE);
  for (let i = n - fade; i < n; i++) wet[i] *= (n - i) / fade;
  return wet;
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'tick.wav'), wav(tick()));
writeFileSync(join(out, 'reveal.wav'), wav(reveal()));
console.log(`wrote ${out}/tick.wav and reveal.wav`);
