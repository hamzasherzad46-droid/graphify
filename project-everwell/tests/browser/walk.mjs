/**
 * Walks through the preview build the way a person would, and checks every screen on the way.
 *
 *   npm run preview:web && node tests/browser/walk.mjs [folder for screenshots]
 *   SCRIPT=lines.txt node tests/browser/walk.mjs   also writes down everything read out that has no recording
 *
 * Needs Playwright with Chromium. The AI is replaced with fixed replies, so nothing is sent anywhere.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });

const { url, close } = await serve(process.env.BUILD ?? 'dist/web');

const problems = [];
const script = process.env.SCRIPT;
const unrecorded = new Set();
const seen = new Set();
const browser = await chromium.launch();

/** Stands in for the voice and the AI, and records what each was given. */
const stubs = () => {
  window.spoken = [];
  window.sent = [];
  let current;
  Object.defineProperty(window, 'speechSynthesis', {
    value: {
      speak(utterance) {
        window.spoken.push(utterance.text);
        window.unrecorded?.(utterance.text);
        current = setTimeout(() => utterance.onend?.({}), 5);
      },
      cancel: () => clearTimeout(current),
      getVoices: () => [],
      pause() {},
      resume() {},
    },
  });
  // Recordings finish as soon as they start, so there's no waiting for an hour of talking.
  AudioBufferSourceNode.prototype.start = function () {
    window.spoken.push('a recording');
    setTimeout(() => this.onended?.(new Event('ended')), 5);
  };
  AudioBufferSourceNode.prototype.stop = () => {};
  // Browsers let one page listen at a time, and these walks run side by side. This one never hears anything.
  class Listening extends EventTarget {
    start() {
      setTimeout(() => this.dispatchEvent(new Event('start')), 5);
    }
    stop() {
      setTimeout(() => this.dispatchEvent(new Event('end')), 5);
    }
    abort() {
      this.stop();
    }
  }
  window.SpeechRecognition = window.webkitSpeechRecognition = Listening;
  const reply = (input) => {
    if (input.includes('"signs"')) return { signs: ['pretending', 'link'] };
    if (input.includes('"private"'))
      return { what: 'This is a Wi-Fi settings screen.', step: 'Press the blue switch at the top right.', done: false, sure: true, private: false, scam: false };
    return {
      kind: 'tech',
      answer: 'The screen turns round when you turn the phone.',
      steps: ['Swipe down from the top right corner.', 'Press the picture of a padlock.'],
      sure: true,
      area: null,
      page: null,
    };
  };
  window.claude = {
    use: async (name) => {
      if (name !== 'sample') throw Object.assign(new Error(), { code: 'not_declared' });
      return {
        json: async (input, options) => {
          window.sent.push({ input, images: options.images?.length ?? 0 });
          return reply(input);
        },
      };
    },
  };
};

/** The rules from the spec that a browser can measure. */
const measure = () => {
  const bad = [];
  const top = document.querySelector('[role=dialog]') ?? document;
  const width = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > width) bad.push('the page scrolls sideways');
  const visible = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && !el.closest('[aria-hidden="true"]') && getComputedStyle(el).visibility !== 'hidden';
  };
  for (const el of document.querySelectorAll('button,[role=button],[role=tab],[role=radio],[role=checkbox],input,textarea')) {
    if (!visible(el)) continue;
    const box = el.getBoundingClientRect();
    const name = el.getAttribute('aria-label') ?? el.textContent;
    if (box.height < 55.5 || box.width < 44) bad.push(`"${name}" is only ${Math.round(box.width)}x${Math.round(box.height)}`);
    if (box.right > width + 1 || box.left < -1) bad.push(`"${name}" runs off the side`);
    if (!name?.trim()) bad.push('a button has no words');
  }
  for (const el of document.querySelectorAll('[dir=auto]')) {
    if (!visible(el) || !el.textContent.trim()) continue;
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    if (parseFloat(style.fontSize) < 18) bad.push(`"${el.textContent.slice(0, 40)}" is ${style.fontSize}`);
    if (box.right > width + 1) bad.push(`"${el.textContent.slice(0, 40)}" runs off the side`);
    if (el.scrollWidth > el.clientWidth + 2 && style.display !== 'inline') bad.push(`"${el.textContent.slice(0, 40)}" is cut off`);
  }
  // One main button to a screen. The black news card is a card, with a card's corners.
  const main = [...top.querySelectorAll('button,[role=button]')].filter(
    (el) => visible(el) && el.getAttribute('role') !== 'radio' && getComputedStyle(el).borderRadius === '34px' && getComputedStyle(el).backgroundColor === 'rgb(18, 19, 22)' && !/^Card/.test(el.getAttribute('aria-label') ?? ''),
  );
  if (main.length > 1) bad.push(`has ${main.length} main buttons: ${main.map((el) => el.textContent).join(', ')}`);
  return bad;
};

const open = async ({ width = 390, height = 844, size } = {}) => {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  const label = `${width}px${size ? ` ${size}` : ''}`;
  page.on('pageerror', (error) => problems.push(`${label}: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`${label}: console: ${message.text().slice(0, 200)}`);
  });
  if (script) {
    await page.exposeFunction('unrecorded', (words) => void unrecorded.add(words));
    // No breaths between lines, so there's time to hear every screen out.
    await page.addInitScript(() => {
      const wait = window.setTimeout;
      window.setTimeout = (run, ms, ...rest) => wait(run, ms === 400 || ms === 150 ? 0 : ms, ...rest);
    });
  }
  await page.addInitScript(stubs);
  await page.goto(url);

  const me = {
    page,
    press: async (name) => {
      const button = page.getByRole('button', { name, exact: typeof name === 'string' }).last();
      await button.click({ timeout: 4000 }).catch(() => {
        throw new Error(`${label}: couldn't press "${name}" on "${me.at}"`);
      });
    },
    choose: (name, role = 'radio') => page.getByRole(role, { name, exact: true }).last().click({ timeout: 4000 }),
    /** The tabs step aside part-way through something, so this goes back first if it has to. */
    tab: async (name) => {
      for (let i = 0; i < 8 && !(await page.getByRole('tab').count()); i++) {
        await page.getByRole('button', { name: /^(Back|Leave|Close)/ }).first().click({ timeout: 4000 }).catch(() => {
          throw new Error(`${label}: no way back from "${me.at}"`);
        });
        await page.waitForTimeout(40);
      }
      await page.getByRole('tab', { name }).click();
    },
    at: '',
    /** Waits for a screen, measures it, hears it, and takes its picture. */
    check: async (words, { quiet } = {}) => {
      await page.getByText(words, { exact: false }).last().waitFor({ timeout: 4000 }).catch(() => {
        throw new Error(`${label}: never saw "${words}" after "${me.at}"`);
      });
      me.at = words;
      await page.waitForTimeout(40);
      for (const bad of await page.evaluate(measure)) problems.push(`${label}: "${words}" ${bad}`);
      if (!quiet) {
        const stop = page.getByRole('button', { name: 'Quiet' });
        if (await stop.count()) await stop.click().catch(() => {});
        await page.evaluate(() => (window.spoken = []));
        await me.press('Listen');
        await page.waitForFunction(() => window.spoken.length > 0, null, { timeout: 3000 }).catch(() => {});
        if (script) await page.getByRole('button', { name: 'Quiet' }).waitFor({ state: 'detached', timeout: 8000 });
        const said = await page.evaluate(() => window.spoken.join(' '));
        if (said.length < 5) problems.push(`${label}: "${words}" has nothing to read aloud`);
      }
      const name = `${String(seen.size).padStart(2, '0')}-${words.replace(/[^a-z0-9]+/gi, '-').slice(0, 30)}`;
      if (shots && !size && width === 390 && !seen.has(words)) await page.screenshot({ path: join(shots, `${name}.png`) });
      seen.add(words);
    },
  };
  return me;
};

const example = async (options) => {
  const me = await open(options);
  await me.check('Welcome to Everwell');
  await me.press('Look around with an example');
  await me.check('Steady on your feet');
  if (options?.size) {
    await me.press('Settings');
    await me.press(/^Text size/);
    await me.choose(options.size);
    await me.check('These words change');
    await me.tab('Today');
  }
  return me;
};

const setup = async (options) => {
  const me = await open(options);
  const { page } = me;
  await me.press('Start');
  await me.check('What should we call you?');
  await page.getByLabel('Your first name').fill('Arthur');
  await me.press('Next');
  await me.check('Which size is easiest to read?');
  await me.press('Next');
  await me.check('May we keep your health answers?');
  await me.press('Yes, keep them on this phone');
  await me.check('Where do you ache, or feel stiff?');
  await me.choose('Knees', 'checkbox');
  await me.press('Next');
  await me.check('Can you stand without holding on');
  await me.choose('Yes, I can');
  await me.press('Next');
  await me.check('Have you fallen in the last year?');
  await me.choose('Yes');
  await me.check('Please ask your GP for a falls check');
  await me.press('Next');
  await me.check('Do you have osteoporosis');
  await me.press('Skip this question');
  await me.check('Is there someone you trust to help?');
  await me.press('Save and finish');
  await me.check('Please add their name.');
  await me.press('Skip this question');
  await me.check('Arthur');
  await me.check('Easy knee movements');
  // Having fallen keeps every movement seated.
  await me.press('Start Easy knee movements');
  await me.check('Before we start');
  await me.press('None of these');
  await me.check('Seated');
  // Everything is still there after closing and opening the app.
  await page.waitForTimeout(300);
  await page.reload();
  await me.check('Arthur');
  await page.context().close();
};

const move = async (options) => {
  const me = await example(options);
  await me.press('Start Steady on your feet');
  await me.check('Check you have');
  await me.press('I’m ready');
  await me.check('Step 1 of 6');
  await me.press('Next step');
  await me.check('Step 2 of 6');
  await me.press('Stop');
  await me.check('You’ve stopped');
  await me.press('Carry on');
  for (let i = 0; i < 4; i++) await me.press('Next step');
  await me.check('Step 6 of 6');
  await me.press('Finish');
  await me.check('How do you feel now?');
  await me.press('Worse');
  await me.check('Did any of them hurt?');
  await me.page.getByRole('checkbox').first().click();
  await me.press('Next');
  await me.check('Easier, the same or harder next time?');
  await me.press('Harder');
  await me.check('As you felt worse');
  await me.press('Back to Today');
  await me.check('Matching pairs');

  await me.tab('Exercise');
  await me.check('Where does it ache?');
  await me.press('Neck');
  await me.check('Do you have any of these with your neck pain?');
  await me.press('Yes, I have one of these');
  await me.check('Call 999 or go to A&E now');
  await me.press('Call 999');
  await me.check('Nothing has been rung');
  await me.press('Close');
  await me.press('I pressed yes by mistake');
  await me.press('None of these');
  await me.check('Pins and needles');
  await me.press('Yes, I have one of these');
  await me.check('See your GP first');
  await me.tab('Exercise');
  await me.press('Hands');
  await me.press('None of these');
  await me.check('A table, and a small towel');
  await me.press('I’m ready');
  await me.check('Turn your palm over');
  await me.press('Stop');
  await me.press('I’m all right, I’ll finish here');
  await me.press('Ask');
  await me.press('I’d rather type');
  await me.page.getByLabel('Your question').last().fill('How do I open a stiff jar?');
  await me.press('Ask this');
  await me.check('jar opener');
  await me.tab('Exercise');
  await me.press('Nothing aches today');
  await me.check('Choose a session');
  await me.tab('Exercise');
  await me.press(/^Preventing falls/);
  await me.check('Preventing falls');
  await me.press(/^Getting up after a fall/);
  await me.check('Stay still for a couple of minutes');
  await me.press('Next');
  await me.check('Step 2 of 6');
  await me.press('Leave this');
  await me.press(/^Check your home/);
  await me.check('Room 1 of 5');
  await me.page.getByRole('checkbox').first().click();
  for (let i = 0; i < 4; i++) await me.press('Next room');
  await me.press('See what’s left');
  await me.check('Still to sort out');
  await me.press('Finish');
  await me.press(/^Your check-ups/);
  await me.press('I’ve had this');
  await me.check('Done ');
  await me.press('Back');
  await me.press('I’ve fallen now');
  await me.check('If you can’t get up, call 999');
  await me.press('I don’t need this');
  await me.tab('Exercise');
  await me.press(/^Strong bones/);
  await me.check('Food for strong bones');
  await me.press(/^Vitamin D/);
  await me.check('10 micrograms');
  await me.tab('Exercise');
  await me.press(/^Long-term pain/);
  await me.check('Pace a job');
  await me.press(/^Pace a job/);
  await me.check('How long will the job take?');
  await me.press('60 min');
  await me.check('How soon does it usually start to hurt?');
  await me.press('30 min');
  await me.check('Do it in 3 parts');
  await me.press('Finish');
  await me.press(/^Pain diary/);
  await me.check('How is your pain today?');
  await me.press('Moderate');
  await me.check('Moderate today');
  await me.page.getByLabel('Your words').fill('Sore after the shops');
  await me.press('Save');
  await me.check('Sore after the shops');
  await me.press('Delete');
  await me.check('Deleted');
  await me.press('Undo');
  await me.check('Sore after the shops');
  await me.tab('Exercise');
  await me.press(/done this week$/);
  await me.check('The aim is to move a little every day');
  await me.page.context().close();
};

const reminders = async (options) => {
  const me = await example(options);
  const { page } = me;
  await me.tab('Reminders');
  await me.check('Coming up');
  await me.press('Add a reminder');
  await me.check('What’s the reminder?');
  await page.getByLabel('Say it or type it').fill('my PIN is 4821');
  await me.press('Next');
  await me.check('We won’t keep that');
  await me.press('Start again');
  await page.getByLabel('Say it or type it').fill('ring the surgery tomorrow at half past 9');
  await me.press('Next');
  await me.check('We’ll remind you tomorrow at 9:30 am.');
  await me.press('Later time');
  await me.check('We’ll remind you tomorrow at 9:45 am.');
  await me.choose('Every week');
  await me.press('Later day');
  await me.check('We’ll remind you every ');
  await me.choose('Every day');
  await me.check('We’ll remind you every day at 9:45 am.');
  await me.choose('Another day');
  await me.press('Later day');
  await me.choose('Tomorrow');
  await me.press('Save');
  await me.check('Tomorrow, 9:45 am');
  await me.press(/^Ring the surgery/);
  await me.check('Change it');
  await me.press('Earlier time');
  await me.press('Save');
  await me.check('Tomorrow, 9:30 am');
  await me.press(/^Ring the surgery/);
  await me.press('Delete it');
  await me.check('Deleted');
  await me.press('Undo');
  await me.check('Ring the surgery');
  await me.press('Add a reminder');
  await page.getByLabel('Say it or type it').fill('the boiler man is called Dave');
  await me.press('Next');
  await me.choose('No date');
  await me.check('No alarm. We’ll keep it');
  await me.press('Save');
  await me.check('The boiler man is called Dave.');
  await page.getByRole('checkbox', { name: 'Done: Ring Sarah' }).click();
  await me.tab('Today');
  await me.check('Ring Sarah');
  if ((await page.getByRole('checkbox', { name: 'Done: Ring Sarah' }).getAttribute('aria-checked')) !== 'true')
    problems.push('Ticking a reminder off does not show on Today');
  await me.tab('Reminders');
  for (const fact of ['my hat is on the hook', 'the stopcock is under the sink']) {
    await me.press('Add a reminder');
    await page.getByLabel('Say it or type it').fill(fact);
    await me.press('Next');
    await me.choose('No date');
    await me.press('Save');
  }
  await me.press('See them all');
  await me.check('All reminders');
  await page.getByLabel('Find one').fill('glasses');
  await me.check('blue tin');
  await me.press('Back');
  await me.press(/See everyone$/);
  await me.check('He has two dogs');
  await me.press('Change Jean');
  await me.check('One thing to remember');
  await page.getByLabel('Their name').fill('Jean Bell');
  await me.press('Save');
  await me.check('Jean Bell');
  await page.context().close();
};

/** A reminder comes up by itself on whatever screen is open, and stays until it's answered. */
const due = async () => {
  const me = await open();
  const { page } = me;
  await page.clock.install({ time: new Date('2026-12-28T14:59:50') });
  await page.reload();
  await me.press('Look around with an example');
  await me.press('Add a reminder');
  await page.getByLabel('Say it or type it').fill('ring Pat at 3');
  await me.press('Next');
  await page.getByText('today at 3:00').waitFor({ timeout: 4000 });
  await me.press('Save');
  await me.tab('Tech');
  await page.clock.runFor(15_000);
  await page.getByRole('dialog', { name: 'Ring Pat' }).waitFor({ timeout: 4000 });
  if (shots) await page.screenshot({ path: join(shots, 'due.png') });
  await page.clock.runFor(120_000);
  if (!(await page.getByRole('dialog', { name: 'Ring Pat' }).count())) problems.push('A due reminder went away by itself');
  await me.press('Done');
  await me.tab('Reminders');
  await page.getByRole('checkbox', { name: 'Done: Ring Pat', checked: true }).waitFor({ timeout: 4000 });
  await page.context().close();
};

const games = async (options) => {
  const me = await example(options);
  const { page } = me;
  await me.tab('Exercise');
  await me.press(/^Games/);
  await me.check('Nobody has shown that games like these');

  await me.press(/^Matching pairs/);
  await me.check('Turn over two cards');
  const card = (n) => page.getByRole('button', { name: new RegExp(`^Card ${n},`) });
  const words = {};
  const count = await page.getByRole('button', { name: /^Card/ }).count();
  for (let i = 1; i <= count; i++) {
    if (await page.getByText('That’s the end of the game').count()) break;
    if (/found/.test((await card(i).getAttribute('aria-label')) ?? '')) continue;
    await card(i).click();
    const label = await card(i).getAttribute('aria-label').catch(() => null);
    if (label) (words[label.split(', ')[1]] ??= []).push(i);
  }
  for (const pair of Object.values(words)) {
    if (await page.getByText('That’s the end of the game').count()) break;
    if (pair.length < 2 || /found/.test(await card(pair[0]).getAttribute('aria-label'))) continue;
    if (!/face down/.test(await card(pair[0]).getAttribute('aria-label'))) await page.waitForTimeout(10);
    for (const n of pair) if (/face down/.test(await card(n).getAttribute('aria-label').catch(() => ''))) await card(n).click();
  }
  await me.check('That’s the end of the game');
  await me.press('Back to Today');
  await me.tab('Exercise');
  await me.press(/^Games/);
  await me.press(/^Word recall/);
  await me.check('Read these words');
  const shown = (await page.locator('body').innerText()).split('\n');
  const word = shown[shown.indexOf('I’ve read them') - 1];
  await me.press('I’ve read them');
  await me.check('Which words did you read?');
  await me.choose(word, 'checkbox');
  await me.press('Check them');
  await me.check('You remembered 1 of');
  await me.press('Finish');
  await me.press('Back to Today');
  await me.tab('Exercise');
  await me.press(/^Games/);
  await me.press(/^What comes next/);
  await me.check('Question 1 of 5');
  await page.getByRole('button').filter({ hasNotText: /Leave|Listen|Ask/ }).first().click();
  await me.check('It’s ', { quiet: true }).catch(() => me.check('it’s '));
  await me.tab('Exercise');
  await me.press(/^Games/);
  await me.press(/^Names and faces/);
  await me.check('Photo 1 of 2');
  await me.press('Show the name');
  await me.press('Not this time');
  await me.press('Show the name');
  await me.press('Yes, I knew');
  await me.check('We’ll show you the ones you missed again soon.');
  await page.context().close();
};

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC',
  'base64',
);

const tech = async (options) => {
  const me = await example(options);
  const { page } = me;
  await me.tab('Tech');
  await me.check('Stuck on a screen?');
  await me.press('Show me');
  await me.check('Cover any bank details');
  const picking = page.waitForEvent('filechooser');
  await me.press('Choose a photo you’ve taken');
  await (await picking).setFiles({ name: 'screen.png', mimeType: 'image/png', buffer: PIXEL });
  await me.check('This is a Wi-Fi settings screen.');
  if ((await page.evaluate(() => window.sent.at(-1).images)) !== 1) problems.push('Show me did not send the photo');
  await me.tab('Tech');
  await me.press(/^AI explained/);
  await me.check('Short lessons, read to you.');
  await me.press(/^What AI is/);
  await me.check('Step 1 of 4');
  for (let i = 0; i < 3; i++) await me.press('Next');
  await me.press('Have a go');
  await me.check('An AI writes');
  await me.press('It’s a person typing');
  await me.check('You said:');
  await me.press('Finish');
  await me.tab('Tech');
  await me.press(/^Step-by-step guides/);
  await me.check('What would you like help with?');
  await me.press(/^iPhone/);
  await me.check('Make your text bigger');
  await me.press(/^Make your text bigger/);
  await me.check('Find Settings and tap it.');
  await me.press('Mine looks different');
  await me.check('Show us a photo of it');
  await page.context().close();
};

const scams = async (options) => {
  const me = await example(options);
  const { page } = me;
  await me.press('More scam news');
  await me.check('Going round now.');
  await me.press(/^A text saying your Apple Pay/);
  await me.check('Forward the text to 7726');
  await me.press('Back');
  await me.choose('Trickiest');
  await me.check('These fool careful people');
  await me.press(/A call that sounds just like your family/);
  await me.check('Why it fools people');
  await me.press('Call my bank on 159');
  await me.check('Nothing has been rung');
  await me.press('Close');
  await me.tab('Scams');
  await me.press('Check it now');
  await me.check('Show us the message or advert');
  await page.getByLabel('What does it say?').fill('Hi Mum, new number. Send £850 today. Don’t tell Dad.');
  await me.press('Check it');
  await me.check('Stop. This looks like a scam.');
  await me.press('Report it');
  await me.check('Report Fraud on 0300 123 2040');
  await me.tab('Scams');
  await me.press('Check it now');
  await page.getByLabel('What does it say?').fill('See you on Sunday, love Jean');
  await me.press('Check it');
  await me.check('Be careful with this one.');
  await me.tab('Scams');
  await me.press('Check it now');
  await me.press(/^It was a phone call/);
  await me.check('How did they get in touch?');
  await me.press('A phone call');
  await me.check('Did they ask you to move money');
  await me.press('No');
  await me.press('No');
  await me.check('Did they tell you to hurry');
  await me.press('No');
  await me.check('We can’t be sure.');
  await me.press('Back');
  await me.press('Yes');
  await me.check('Hang up, or shut the door.');
  await me.tab('Scams');
  await me.press(/^A family safe phrase/);
  await me.check('Scammers can copy a voice.');
  await me.press('Leave this');
  await me.check('Scam news');
  await page.context().close();
};

const askThings = async (options) => {
  const me = await example(options);
  const { page } = me;
  const say = async (words) => {
    await page.getByLabel('Your question').fill(words);
    await me.press('Ask this');
  };
  await me.press('Ask');
  await me.check('Speak when you’re ready.', { quiet: true });
  await me.press('I’d rather type');
  await me.check('What would you like to know?');
  await say('Who has my spare key?');
  await me.check('My spare key is with Jean.');
  await say('My neck is stiff');
  await me.check('Is it your neck?');
  await say('Remember my password is rosebud');
  await me.check('We won’t keep that');
  await say('Should I take more tablets?');
  await me.check('Ask your GP or pharmacist');
  await say('Is this message a scam?');
  await me.check('Let’s check it together');
  await say('How do I make my text bigger?');
  await me.check('We can show you how, one step at a time.');
  if ((await page.evaluate(() => window.sent.length)) > 0) problems.push('The AI was asked something the phone could answer');
  await say('Why has my picture gone sideways?');
  await me.check('The screen turns round');
  await me.press('Show me the steps');
  await me.check('Step 1 of 2');
  await say('I’ve got chest pain');
  await me.check('Call 999 now');
  await me.press('I don’t need this');
  await me.check('Steady on your feet');
  await page.context().close();
};

const settings = async (options) => {
  const me = await example(options);
  const { page } = me;
  const from = async (row, words) => {
    await me.tab('Today');
    await me.press('Settings');
    await me.press(row);
    await me.check(words);
  };
  await me.press('Settings');
  await me.check('Someone you trust');
  await from(/^Voice/, 'Should we read each step');
  await from(/^Someone you trust/, 'Their phone number');
  await from(/^Your answers/, 'It’s saved as you go.');
  await from(/^Your subscription/, '£7.99 a month');
  await me.press('Start for £7.99 a month');
  await me.check('Nothing has been charged.');
  await me.press('Close');
  await from(/^Backup/, 'Everything you tell us stays on this phone.');
  await from(/^About/, 'Fixed rules choose your movements, not AI.');
  await from(/^Privacy/, 'We never show adverts');
  await me.press('Delete my health answers');
  await me.check('Delete your health answers?');
  await me.press('Delete them');
  await me.press('Delete everything');
  await me.check('It can’t be undone.');
  await me.page.getByRole('dialog').getByRole('button', { name: 'Delete everything' }).click();
  await me.check('Welcome to Everwell');
  await page.waitForTimeout(300);
  await page.reload();
  await me.check('Welcome to Everwell');
  await page.context().close();
};

const stuck = async () => {
  const me = await example();
  const { page } = me;
  for (let i = 0; i < 4; i++) {
    await page.mouse.click(200, 366);
    await page.waitForTimeout(200);
  }
  await me.check('Would you like some help?');
  await me.press('No, I’m all right');
  await page.context().close();
};

const walks = { setup, move, reminders, games, scams, tech, askThings, settings };
const jobs = [];
for (const options of [{}, { width: 360, height: 640 }, { width: 390, size: 'Largest' }, { width: 1024, height: 768 }])
  for (const [name, walk] of Object.entries(walks)) jobs.push([`${name} ${JSON.stringify(options)}`, () => walk(options)]);
jobs.push(['stuck', stuck], ['due', due]);

const only = process.env.ONLY;
const queue = jobs.filter(([name]) => !only || name.includes(only));
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const [name, run] = job;
      await run().catch((error) => problems.push(`${name}: ${error.message}`));
    }
  }),
);
await browser.close();
close();
if (script) writeFileSync(script, [...unrecorded].join('\n'));
console.log(`${seen.size} different screens checked, at four sizes.`);
if (problems.length > 0) {
  console.log([...new Set(problems)].join('\n'));
  process.exit(1);
}
console.log('No problems.');
