/** Made-up students with a random term's work, the same every time for the same number. */
import { at, essay, exam, lesson, plus, student } from './study-helpers.mjs';

export function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function made(r) {
  const n = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const start = plus(at('2027-01-04'), n(0, 160));
  const s = student({
    studyPrefs: { max: [120, 180, 240, 360][n(0, 3)], off: r() < 0.4 ? [n(0, 6)] : [] },
    sessions: Array.from({ length: n(0, 9) }, (_, i) => {
      const h = n(9, 16);
      return lesson(`c${i}`, n(0, 4), `${String(h).padStart(2, '0')}:00`, `${h + n(1, 3)}:00`);
    }),
    assignments: Array.from({ length: n(0, 4) }, (_, i) => essay(`a${i}`, plus(start, n(1, 45), n(9, 17)), n(2, 24) / 2)),
    exams: Array.from({ length: n(0, 3) }, (_, i) => exam(`e${i}`, plus(start, n(2, 55), 10), n(4, 40) / 2)),
  });
  return { s, start };
}
