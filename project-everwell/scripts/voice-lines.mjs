/**
 * Writes down every line Everwell's own voice needs to say, for scripts/make-voice.py to record.
 *
 *   npm run preview:web && SCRIPT=heard.txt node tests/browser/walk.mjs
 *   node scripts/voice-lines.mjs heard.txt lines.json
 *
 * The walk gives the words on the screens. Everything else is worked out here. Lines that are already recorded are kept.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const [heard, out] = process.argv.slice(2);
const load = async (name) => (await runnerImport(`./src/${name}.ts`, { logLevel: 'error' })).module;
const { sentences } = await load('voice/lines');
const { exampleState } = await load('state/example');
const { WORDS } = await load('rules/games');
const { PRICE } = await load('config');

const groups = {};
const seen = new Set();
const add = (group, ...texts) => {
  for (const text of texts)
    for (const line of sentences(/[.!?:]$/.test(text.trim()) ? text : `${text.trim()}.`))
      if (!seen.has(line)) {
        seen.add(line);
        (groups[group] ??= []).push(line);
      }
};
const upTo = (most, from = 1) => Array.from({ length: most - from + 1 }, (_, i) => i + from);

// Words from the screens, leaving out any with a time or date that will have changed by tomorrow.
const MOVES_ON = /\d:\d\d|\b\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December)\b/;
const screens = heard && existsSync(heard) ? sentences(readFileSync(heard, 'utf8')) : [];
const before = existsSync('assets/voice/lines.json') ? JSON.parse(readFileSync('assets/voice/lines.json', 'utf8')) : {};
const OWN = /surgery|boiler man|stopcock|My hat|Dave|Arthur|Jean Bell/;
add('screens', ...screens.filter((line) => !MOVES_ON.test(line) && !OWN.test(line) && !(line in before)));

const example = exampleState(new Date(2026, 11, 26));
add('screens', example.contact.name, ...example.notes.map((note) => note.text), ...example.people.flatMap((p) => [p.name, p.fact]));

add('screens', 'Hello', 'There’s no rush', 'Sit back, get comfortable, and we’ll take it slowly');
add('screens', 'This voice was made by a computer', 'It isn’t a real person');
add('screens', 'For example, ring the surgery tomorrow at 9', 'Remind me to ring the surgery at 9', 'Ring the surgery');
add('screens', 'If you start today', `You pay ${PRICE} now`, `Then ${PRICE}`, 'The same every month until you cancel');

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = { January: 31, February: 29, March: 31, April: 30, May: 31, June: 30, July: 31, August: 31, September: 30, October: 31, November: 30, December: 31 };
add('small', 'Good morning', 'Good afternoon', 'Good evening', 'Today', 'Tomorrow', 'Yesterday', 'Every day', 'Done', 'Yes', 'Then', 'Not quite');
add('small', 'In the morning', 'In the afternoon', 'In the evening', 'At night', 'You added this', 'We’ll remind you', 'Your reminders');
for (const day of DAYS) add('small', day, `Every ${day}`, ...['morning', 'afternoon', 'evening', 'night'].map((part) => `${day} ${part}`));
add('small', ...WORDS, ...Object.keys(MONTHS), 'Spring', 'Summer', 'Autumn', 'Winter');
add('small', ...upTo(110, 0).map(String), ...upTo(60, 2).map((n) => `${n} minutes`), ...upTo(30, 3).map((n) => `About ${n} minutes`));
add('small', ...upTo(16).map((n) => `Card ${n}`), ...upTo(8).map((n) => `Part ${n}`), ...upTo(30, 5).map((n) => `Then rest for ${n}`));
add('small', ...upTo(15, 2).map((n) => `${n} movements`), ...upTo(7).map((n) => `Question ${n} of 7`), ...upTo(8, 3).map((n) => `Choose ${n}`));
add('small', ...upTo(12).flatMap((of) => upTo(of).map((n) => `Step ${n} of ${of}`)), '1 of 2 days', '0 of 2 days', ...upTo(7, 2).map((n) => `${n} days`));
add('small', ...upTo(8, 3).flatMap((of) => upTo(of).flatMap((n) => [`You remembered ${n} of ${of}`, `You remembered ${n} of ${of} words`, `You got ${n} of ${of}`])));
add('small', ...[3, 4, 6, 8].flatMap((all) => [`You found all ${all} pairs`, ...upTo(all, 0).map((n) => `${n} of ${all} pairs found`)]));
add('small', 'You’ve done a session on 1 day this week', ...upTo(7, 2).map((n) => `You’ve done a session on ${n} days this week`), ...upTo(6, 2).map((n) => `Do it in ${n} parts`));
add('small', ...upTo(2032, 2025).map(String));

for (const [month, days] of Object.entries(MONTHS)) add('dates', ...upTo(days).map((day) => `${day} ${month}`));
const minutes = (step) => upTo(60 / step, 1).map((n) => String((n - 1) * step).padStart(2, '0'));
for (const hour of upTo(12)) add('clock', ...minutes(1).map((minute) => `It’s ${hour}:${minute}`));
for (const half of ['am', 'pm']) for (const hour of upTo(12)) add('times', ...minutes(5).map((minute) => `${hour}:${minute} ${half}`));

const SKIP = /^(id|sources?|signOff|photo|url|kind|routine|area|icon|date|at|needs?|level|which|checked)$/;
const collect = (group, value, key = '') => {
  if (SKIP.test(key)) return;
  if (typeof value === 'string') {
    if (/^[A-Z£“0-9]/.test(value) && !/^\d{4}-/.test(value)) add(group, value);
  } else if (value && typeof value === 'object')
    for (const [name, inside] of Object.entries(value)) collect(group, inside, Array.isArray(value) ? '' : name);
};
for (const name of ['routines', 'moves', 'alerts', 'safety', 'pages', 'guides', 'lessons']) collect(name, { ...(await load(`content/${name}`)) });
add('screens', ...Object.keys(before));

writeFileSync(out, JSON.stringify(groups, null, 1));
for (const [name, lines] of Object.entries(groups)) console.log(name, lines.length);
