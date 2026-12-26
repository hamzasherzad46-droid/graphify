/**
 * Opens the release build while nothing is approved, and checks that no unapproved words get out.
 *
 *   npm run release:web && node tests/browser/release.mjs
 */
import { createRequire } from 'node:module';
import { runnerImport } from 'vite';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const load = async (name) => (await runnerImport(`./src/content/${name}.ts`, { logLevel: 'error' })).module;
const [{ MOVES }, { ROUTINES }, pages, { SAFETY_CHECKS }, { GUIDES }, { LESSONS }, { ALERTS }] = await Promise.all(
  ['moves', 'routines', 'pages', 'safety', 'guides', 'lessons', 'alerts'].map(load),
);
const hidden = [
  'Draft.',
  ...[...MOVES, ...ROUTINES, ...GUIDES, ...LESSONS, ...ALERTS, ...pages.PAGES, pages.GETTING_UP, pages.CANT_GET_UP]
    .filter((item) => !item.signOff)
    .map((item) => item.name ?? item.title),
  ...SAFETY_CHECKS.filter((check) => !check.signOff).flatMap((check) => check.steps.flatMap((step) => step.signs)),
];
if (hidden.some((words) => typeof words !== 'string')) throw new Error('The content has changed shape');

const { url, close } = await serve(process.env.BUILD ?? 'dist/release');
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const problems = [];
page.on('pageerror', (error) => problems.push(error.message));

let screens = 0;
const look = async (where, expected) => {
  await page.getByText(expected).last().waitFor({ timeout: 4000 }).catch(() => problems.push(`${where}: never saw “${expected}”`));
  // The 999 heading is always shown. It only shares its first words with an unapproved page.
  const words = (await page.locator('body').innerText()).replace('If you can’t get up, call 999', '');
  screens++;
  for (const leak of hidden) if (words.includes(leak)) problems.push(`${where}: shows “${leak}”, which isn’t approved`);
};
const press = (name) =>
  page.getByRole('button', { name, exact: typeof name === 'string' }).last().click({ timeout: 4000 })
    .catch(() => problems.push(`couldn’t press ${name}`));
/** The tabs step aside part-way through something, so this goes back first if it has to. */
const tab = async (name) => {
  for (let i = 0; i < 8 && !(await page.getByRole('tab').count()); i++) {
    await page.getByRole('button', { name: /^(Back|Leave|Close|I don’t need this)/ }).first().click({ timeout: 4000 });
    await page.waitForTimeout(40);
  }
  await page.getByRole('tab', { name }).click({ timeout: 4000 });
};
const ask = async (words) => {
  await page.getByLabel('Your question').last().fill(words);
  await press('Ask this');
};

await page.goto(url);
await look('Welcome', 'Welcome to Everwell');
await press('Start');
await press('Skip this question');
await press('Skip this question');
await press('Yes, keep them on this phone');
await page.getByRole('checkbox', { name: 'Neck' }).click();
await press('Next');
for (let i = 0; i < 4; i++) await press('Skip this question');
await look('Today', 'Reminders');
await press(/^Start /);
await look('Subscription', '£7.99 a month');
await tab('Exercise');
await look('Move', 'Where does it ache?');
await press('Neck');
await look('Neck', 'Not ready yet');
await tab('Exercise');
await press('Nothing aches today');
await look('Sessions', 'still being checked by a physiotherapist');
await tab('Exercise');
await press(/^Preventing falls/);
await look('Falls', 'still having this checked');
await press('I’ve fallen now');
await look('Fallen', 'If you can’t get up, call 999');
await tab('Reminders');
await look('Reminders', 'Nothing yet');
await press('Add a reminder');
await look('Adding a reminder', 'What’s the reminder?');
await tab('Scams');
await look('Scams', 'There’s nothing here yet');
await page.getByRole('radio', { name: 'Trickiest' }).click();
await look('Trickiest scams', 'There’s nothing here yet');
await press('Check it now');
await look('Scam check', 'How did they get in touch?');
await tab('Tech');
await look('Tech help', 'Stuck on a screen?');
await press('Ask');
await press('I’d rather type');
await ask('My knee aches');
await look('Asking about an ache', 'then show you some gentle movements');
await press('Yes, start');
await look('Knee', 'Not ready yet');
await press('Ask');
await press('I’d rather type');
await ask('Should I take vitamin D?');
await look('Asking about health', 'Ask your GP or pharmacist');
await ask('I’ve got chest pain');
await look('Emergency', 'Call 999 now');

await browser.close();
close();
console.log(`${screens} release screens checked for ${hidden.length} unapproved words and names.`);
if (problems.length > 0) {
  console.log(problems.join('\n'));
  process.exit(1);
}
console.log('No problems.');
