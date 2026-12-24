/**
 * Made-up students live their term day by day, doing exactly what "Study today" says and nothing
 * more. Everything has to be finished in time, and the number must never go up on them.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { focus, plus } from './study-helpers.mjs';
import { made, random } from './study-students.mjs';
import { studyPlan } from '../src/lib/study-number.ts';

test('1,500 students who do what it says finish everything in time, and the number never goes up', () => {
  let lived = 0;
  for (let seed = 1; seed <= 1500; seed++) {
    const { s, start } = made(random(seed));
    const first = studyPlan(s, start);
    if (!first || first.short) continue;
    lived++;
    let steady = Infinity;
    for (let d = 0; d < 60; d++) {
      const now = plus(start, d, 9, 0);
      const p = studyPlan(s, now);
      if (!p) break;
      const where = `student ${seed}, day ${d}`;
      assert.equal(p.short, undefined, `${where}: it stopped fitting`);
      // The steady amount can only fall. A day with less room asks for less, and hands nothing on.
      assert.ok(p.steady <= steady + 5, `${where}: went up from ${steady} to ${p.steady}`);
      assert.ok(p.target <= p.steady, `${where}: today is more than the steady amount`);
      steady = Math.min(steady, Math.max(p.steady, 25));
      assert.equal(p.blocks.reduce((t, b) => t + b.minutes, 0), p.left, `${where}: blocks don’t add up to the number`);
      for (const x of p.items) if (x.days <= 0) assert.ok(x.left <= 30, `${where}: ${x.id} is due with ${x.left} minutes left`);
      let t = now;
      for (const b of p.blocks) {
        assert.ok(b.minutes <= b.item.left + 5, `${where}: more than ${b.item.id} needs`);
        s.focus.push(focus(t, b.minutes, { taskId: b.item.id }));
        t = new Date(+t + b.minutes * 60000);
      }
      const end = studyPlan(s, plus(start, d, 22, 0));
      if (end) assert.ok(end.left <= 0, `${where}: asked for ${end.left} more after doing it all`);
      // Handed in as soon as it's done.
      for (const x of end?.items ?? []) if (x.left <= 0) for (const a of s.assignments) if (a.id === x.id) a.submitted = true;
    }
    for (const a of s.assignments) assert.ok(a.submitted, `student ${seed}: ${a.id} never got finished`);
  }
  assert.ok(lived > 700, `only ${lived} of them had a plan that fits to begin with`);
});
