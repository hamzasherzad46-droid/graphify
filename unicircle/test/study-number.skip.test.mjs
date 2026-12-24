/** Made-up students who skip half their days: the app has to have told them the truth about tomorrow. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { focus, plus } from './study-helpers.mjs';
import { made, random } from './study-students.mjs';
import { studyPlan } from '../src/lib/study-number.ts';

test('students who skip days are told the truth: tomorrow is what it said it would be', () => {
  let compared = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const r = random(seed * 7);
    const { s, start } = made(r);
    for (let d = 0; d < 40; d++) {
      const now = plus(start, d, 9, 0);
      const p = studyPlan(s, now);
      if (!p) break;
      if (r() < 0.5 || p.short) {
        // Skipped: tomorrow has to be what it said it would be.
        const next = studyPlan(s, plus(start, d + 1, 9, 0));
        // (Late work is spread over two days from whichever day it is, and exams end, so only days without either.)
        const same = next && next.items.length === p.items.length && p.items.every((x) => x.days > 1);
        if (same && !p.short && !next.short && !p.usesDaysOff && !next.usesDaysOff) {
          compared++;
          assert.ok(Math.abs(next.steady - p.tomorrow) <= 5, `student ${seed}, day ${d}: said ${p.tomorrow}, was ${next.steady}`);
        }
        continue;
      }
      let t = now;
      for (const b of p.blocks) {
        s.focus.push(focus(t, b.minutes, { taskId: b.item.id }));
        t = new Date(+t + b.minutes * 60000);
      }
    }
  }
  assert.ok(compared > 500, `only ${compared} skipped days to compare`);
});
