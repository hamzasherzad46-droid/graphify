/** "Study today", checked against sums worked out by hand. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, deck, essay, exam, focus, lesson, plus, student } from './study-helpers.mjs';
import { cardMinutes, courseworkMinutes, examMinutes, gapNow, studyItems, studyPlan, studyTime, usualStart } from '../src/lib/study-number.ts';
import { breakOn, classesOn, freeGaps } from '../src/lib/classes.ts';

const NOW = at('2027-01-11'); // a Monday
const plan = (x, now = NOW) => studyPlan(student(x), now);

test('one essay: the hours left, spread over the days before it’s due', () => {
  // 10 hours, due Saturday: five days (Mon to Fri), two hours each.
  const p = plan({ assignments: [essay('A', plus(NOW, 5, 12), 10)] });
  assert.equal(p.left, 120);
  assert.equal(p.target, 120);
  assert.equal(p.pinch.id, 'A');
  assert.equal(p.short, undefined);
  assert.deepEqual(p.blocks.map((b) => [b.item.id, b.minutes, b.from]), [['A', 120, '09:00']]);
});

test('skipping today makes the other days longer, by the right amount', () => {
  const p = plan({ assignments: [essay('A', plus(NOW, 5, 12), 10)] });
  assert.equal(p.tomorrow, 150); // 10 hours over 4 days
  assert.equal(p.tomorrowIfDone, 120);
  assert.deepEqual(p.week.map((d) => d.minutes), [120, 120, 120, 120, 120, 0, 0]);
});

test('time done today comes off today’s number, and doesn’t shift the target', () => {
  const p = plan({ assignments: [essay('A', plus(NOW, 5, 12), 10)], focus: [focus(at('2027-01-11', 8), 50, { taskId: 'A' })] });
  assert.equal(p.target, 120);
  assert.equal(p.done, 50);
  assert.equal(p.left, 70);
  assert.equal(p.items[0].left, 550);
});

test('the tightest deadline sets the number, not the average', () => {
  // 6 hours by Wednesday (Mon, Tue: 3h a day), plus a far exam that alone needs far less.
  const p = plan({ assignments: [essay('A', plus(NOW, 2, 12), 6)], exams: [exam('E', plus(NOW, 21, 10), 10)] });
  assert.equal(p.target, 180);
  assert.equal(p.pinch.id, 'A');
  assert.deepEqual(p.blocks.map((b) => b.item.id), ['A']);
});

test('two things at once: each gets what keeps it on course', () => {
  // A: 5h over 5 days = 1h. A and E together: 5 + 15 = 20h over 10 days = 2h.
  const p = plan({ assignments: [essay('A', plus(NOW, 5, 12), 5)], exams: [exam('E', plus(NOW, 10, 10), 15)] });
  assert.equal(p.target, 120);
  assert.deepEqual(p.blocks.map((b) => [b.item.id, b.minutes]), [['A', 60], ['E', 60]]);
  assert.deepEqual(p.blocks.map((b) => b.from), ['09:00', '10:10']);
});

test('classes take their time: a packed day holds less, so the others hold more', () => {
  const classes = [lesson('L1', 0, '09:00', '13:00'), lesson('L2', 0, '14:00', '19:00')];
  const p = plan({ sessions: classes, assignments: [essay('A', plus(NOW, 3, 12), 8)] });
  // Monday has 9:00–21:30 less the classes and the walk: 13:10–13:50 and 19:10–21:30, 3 hours, half of it for study.
  assert.equal(p.target, 90);
  assert.deepEqual(p.week.slice(0, 3).map((d) => d.minutes), [90, 195, 195]);
  assert.equal(p.blocks[0].from, '13:10');
});

test('days off are left alone when everything still fits', () => {
  const prefs = { off: [1] }; // Tuesday
  const p = plan({ studyPrefs: prefs, assignments: [essay('A', plus(NOW, 5, 12), 8)] });
  assert.equal(p.target, 120); // 8h over Mon, Wed, Thu, Fri
  assert.deepEqual(p.week.slice(0, 5).map((d) => [d.minutes, d.off]), [[120, false], [0, true], [120, false], [120, false], [120, false]]);
  const tue = plan({ studyPrefs: prefs, assignments: [essay('A', plus(NOW, 5, 12), 6)] }, plus(NOW, 1));
  assert.equal(tue.left, 0);
  assert.equal(tue.dayOff, true);
  assert.equal(tue.tomorrow, 120);
});

test('days off are used when it wouldn’t fit without them', () => {
  const p = plan({ studyPrefs: { off: [1] }, assignments: [essay('A', plus(NOW, 2, 12), 6)] });
  assert.equal(p.usesDaysOff, true);
  assert.equal(p.target, 180);
  assert.equal(p.short, undefined);
});

test('too much work: says what doesn’t fit, by how much, and the longer day that would do it', () => {
  // 12 hours by Wednesday at 4 hours a day: 4 hours too many. Six hours a day would do it.
  const p = plan({ assignments: [essay('A', plus(NOW, 2, 12), 12)] });
  assert.equal(p.short.item.id, 'A');
  assert.equal(p.short.minutes, 240);
  assert.equal(p.short.max, 360);
  assert.equal(p.target, 240);
  const fixed = plan({ studyPrefs: { max: 360 }, assignments: [essay('A', plus(NOW, 2, 12), 12)] });
  assert.equal(fixed.short, undefined);
  assert.equal(fixed.target, 360);
});

test('late in the day: only what still fits, and tomorrow takes the rest', () => {
  const p = plan({ assignments: [essay('A', plus(NOW, 5, 12), 10)] }, at('2027-01-11', 22));
  assert.equal(p.left, 60);
  assert.equal(p.late, true);
  assert.equal(plan({ assignments: [essay('A', plus(NOW, 5, 12), 10)] }, at('2027-01-11', 23, 55)).left, 0);
});

test('something far off gets a proper sitting or nothing, never ten minutes', () => {
  assert.equal(plan({ exams: [exam('E', plus(NOW, 20, 10), 3)] }).target, 25);
  assert.equal(plan({ exams: [exam('E', plus(NOW, 90, 10), 10)] }).target, 0);
  assert.equal(plan({ exams: [exam('E', plus(NOW, 200, 10), 10)] }), null);
});

test('due today is today’s work, and late work isn’t forgotten', () => {
  assert.equal(plan({ assignments: [essay('A', plus(NOW, 0, 17), 2)] }).target, 120);
  const late = plan({ assignments: [essay('A', plus(NOW, -2, 12), 2)] });
  assert.equal(late.target, 60);
  assert.equal(late.items[0].days, -2);
  assert.equal(plan({ assignments: [essay('A', plus(NOW, -20, 12), 2)] }), null);
});

test('handed in or sat: gone from the plan', () => {
  assert.equal(plan({ assignments: [essay('A', plus(NOW, 5, 12), 10, { submitted: true })] }), null);
  assert.equal(plan({ exams: [exam('E', at('2027-01-11', 8), 10)] }), null);
});

test('estimates: words, kind and weight for coursework, topics for exams', () => {
  assert.equal(courseworkMinutes({ kind: 'Essay', wordCount: 2000, weight: 50 }), 720);
  assert.equal(courseworkMinutes({ kind: 'Essay', weight: 50 }), 720);
  assert.equal(courseworkMinutes({ kind: 'Problem set', weight: 10 }), 150); // 2.4h, to the nearest half hour
  assert.ok(courseworkMinutes({ kind: 'Dissertation', wordCount: 10000, weight: 100 }) >= 80 * 60);
  assert.equal(examMinutes({ topics: [] }), 600);
  assert.equal(examMinutes({ topics: [{ confidence: 0 }, { confidence: 3 }] }), 210);
});

test('steps ticked off and time put in both count, whichever says more', () => {
  const steps = [1, 2, 3, 4].map((n) => ({ id: `m${n}`, title: `Step ${n}`, done: n <= 2 }));
  const a = essay('A', plus(NOW, 5, 12), undefined, { wordCount: 2000, milestones: steps });
  const it = studyItems(student({ assignments: [a] }), NOW)[0];
  assert.equal(it.left, 360);
  assert.equal(it.next, 'Step 3');
  assert.equal(it.guess, true);
  const worked = studyItems(student({ assignments: [a], focus: [focus(at('2027-01-09', 10), 480, { taskId: 'A' })] }), NOW)[0];
  assert.equal(worked.left, 240);
});

test('the student’s own answer replaces the estimate from the moment they give it', () => {
  const steps = [1, 2, 3, 4].map((n) => ({ id: `m${n}`, title: `Step ${n}`, done: n <= 3 }));
  const a = essay('A', plus(NOW, 5, 12), undefined, { milestones: steps, workLeft: { min: 100, at: at('2027-01-10', 12).toISOString(), done: 0.5 } });
  // Half the steps were done when they said 100 minutes; now half of the rest is.
  assert.equal(studyItems(student({ assignments: [a] }), NOW)[0].left, 50);
  // Work from before they said it is already in it.
  assert.equal(studyItems(student({ assignments: [a], focus: [focus(at('2027-01-10', 9), 90, { taskId: 'A' })] }), NOW)[0].left, 50);
});

test('focus time with only a module counts towards the next thing due in it', () => {
  const s = student({ assignments: [essay('A', plus(NOW, 5, 12), 5), essay('B', plus(NOW, 9, 12), 5)], focus: [focus(at('2027-01-10', 10), 60, { moduleId: 'psy' }), focus(at('2027-01-10', 12), 30, { moduleId: 'sta' })] });
  assert.deepEqual(studyItems(s, NOW).map((x) => x.left), [240, 300]);
});

test('finished but not handed in: a reminder to do that, not more hours', () => {
  const s = { assignments: [essay('A', plus(NOW, 5, 12), 2)], focus: [focus(at('2027-01-10', 10), 120, { taskId: 'A' })] };
  const p = plan(s);
  assert.equal(p.items[0].left, 30);
  assert.equal(p.blocks[0].title, 'Check it over and hand it in');
});

test('flashcards come first, for a few minutes, on top', () => {
  const p = plan({ decks: [deck('D', 20, at('2027-01-10'))], assignments: [essay('A', plus(NOW, 5, 12), 10)] });
  assert.equal(p.cards, 10);
  assert.equal(p.left, 120);
  assert.deepEqual(p.blocks.map((b) => [b.kind, b.minutes, b.from]), [['cards', 10, '09:00'], ['work', 120, '09:20']]);
  const only = plan({ decks: [deck('D', 200, at('2027-01-10'))] });
  assert.equal(only.left, 0);
  assert.equal(only.cards, 20);
  assert.equal(cardMinutes(0), 0);
});

test('a holiday stops weekly classes, not ones with a date', () => {
  const s = student({ sessions: [lesson('W', 0, '10:00', '11:00'), lesson('One', undefined, '12:00', '13:00', { date: at('2027-01-11', 12).toISOString() })], breaks: [{ id: 'b', from: '2026-12-19', to: '2027-01-11' }] });
  assert.deepEqual(classesOn(s, NOW).map((c) => c.id), ['One']);
  assert.deepEqual(classesOn(s, plus(NOW, 7)).map((c) => c.id), ['W']);
  assert.ok(breakOn(s, NOW) && !breakOn(s, plus(NOW, 1)));
});

test('free gaps: around classes, with time to walk, overlaps counted once', () => {
  const s = student({ sessions: [lesson('A', 0, '10:00', '11:00'), lesson('B', 0, '10:30', '12:00'), lesson('C', 0, '14:00', '15:00')] });
  assert.deepEqual(freeGaps(s, NOW, 540, 1080).map((g) => [g.start, g.end, g.after?.id, g.before?.id]), [
    [540, 590, undefined, 'A'],
    [730, 830, 'B', 'C'],
    [910, 1080, 'C', undefined],
  ]);
  assert.equal(gapNow(s, at('2027-01-11', 12, 30)).before.id, 'C');
  assert.equal(gapNow(s, at('2027-01-11', 14, 30)), null);
});

test('learns the hour they usually start, once there’s enough to go on', () => {
  const days = (n, h) => Array.from({ length: n }, (_, i) => focus(plus(NOW, -i - 1, h, 5 * i), 25));
  assert.equal(usualStart(days(3, 18), NOW), null);
  assert.equal(usualStart(days(6, 18), NOW), 18 * 60 + 15);
  // All over the place: no usual time.
  assert.equal(usualStart([9, 12, 15, 18, 21, 7].map((h, i) => focus(plus(NOW, -i - 1, h, 0), 25)), NOW), null);
  const p = plan({ assignments: [essay('A', plus(NOW, 5, 12), 10)], focus: days(6, 18) });
  assert.equal(p.blocks[0].from, '18:15');
});

test('nothing due: no number, rather than a made-up one', () => {
  assert.equal(plan({}), null);
});

test('time in words', () => {
  assert.deepEqual([45, 60, 80, 0].map(studyTime), ['45m', '1h', '1h 20m', '0m']);
});
