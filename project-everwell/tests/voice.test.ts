import { describe, expect, it } from 'vitest';
import { sentences, turns } from '../src/voice/lines';
import { type PhoneVoice, pickVoice } from '../src/voice/voices';

const apple = (kind: string, name: string, language = 'en-GB'): PhoneVoice => ({
  identifier: `com.apple.voice.${kind}.${language}.${name.split(' ')[0]}`,
  name,
  language,
  quality: kind === 'enhanced' ? 'Enhanced' : 'Default',
});
const android = (name: string, language = 'en-GB'): PhoneVoice => ({ identifier: name, name, language, quality: 'Enhanced' });

describe('choosing the voice', () => {
  const plain = [apple('compact', 'Kate'), apple('compact', 'Daniel'), apple('compact', 'Samantha', 'en-US')];

  it('is a British man on an iPhone straight out of the box', () => {
    expect(pickVoice(plain)).toBe('com.apple.voice.compact.en-GB.Daniel');
  });

  it('moves to a more natural voice when one has been downloaded', () => {
    const better = [...plain, apple('enhanced', 'Daniel (Enhanced)')];
    expect(pickVoice(better)).toBe('com.apple.voice.enhanced.en-GB.Daniel');
    expect(pickVoice([...better, apple('premium', 'Jamie (Premium)')])).toBe('com.apple.voice.premium.en-GB.Jamie');
  });

  it('never takes a voice that sends the words to Google', () => {
    expect(pickVoice([android('en-gb-x-rjs-network'), android('en-gb-x-gba-local'), android('en-gb-x-gbd-local')])).toBe(
      'en-gb-x-gbd-local',
    );
    expect(pickVoice([android('en-gb-x-rjs-network')])).toBeUndefined();
  });

  it('only takes a British one, and leaves it to the phone when there is none', () => {
    expect(pickVoice([apple('compact', 'Daniel', 'fr-FR'), apple('compact', 'Kate')])).toBeUndefined();
    expect(pickVoice([])).toBeUndefined();
  });
});

describe('what gets read', () => {
  it('keeps prices, times and phone numbers whole', () => {
    expect(sentences('It costs £7.99 a month. Cancel any time!')).toEqual(['It costs £7.99 a month.', 'Cancel any time!']);
    expect(sentences('“Is this real?” Ring 159.\n\nDon’t reply')).toEqual(['“Is this real?”', 'Ring 159.', 'Don’t reply']);
    expect(sentences(' … . ')).toEqual([]);
  });

  const clips = Object.fromEntries(
    ['Your reminders.', 'Well done.', 'Today.', '6:30 pm.', 'Every Monday.', 'Friday.', '1 January.', '2027.', 'It’s 6:21.', 'In the evening.', 'We’ll remind you.', 'Tomorrow.', 'Ring your bank.'].map(
      (line, at) => [line, [0, at * 10, 10] as const],
    ),
  );
  const read = (text: string) => turns(text, clips).map(({ line, clip }) => (clip ? line : `phone: ${line}`));

  it('uses the recording for every line that has one, and the phone for the rest, in order', () => {
    expect(read('Your reminders. Ring Sarah. Feed the cat. Well done.')).toEqual([
      'Your reminders.',
      'phone: Ring Sarah. Feed the cat.',
      'Well done.',
    ]);
    expect(read('constructor')).toEqual(['phone: constructor']);
  });

  it('cuts a line that changes, so only someone’s own words are left to the phone', () => {
    expect(read('Ring Sarah, Today, 6:30\u00A0pm.')).toEqual(['phone: Ring Sarah.', 'Today.', '6:30 pm.']);
    expect(read('Bins, Every Monday, 6:30 pm.')).toEqual(['phone: Bins.', 'Every Monday.', '6:30 pm.']);
    expect(read('Eye test, Friday 1 January 2027, 6:30 pm.')).toEqual(['phone: Eye test.', 'Friday.', '1 January.', '2027.', '6:30 pm.']);
    expect(read('It’s 6:21 in the evening.')).toEqual(['It’s 6:21.', 'In the evening.']);
    expect(read('Then something on Friday 1 January 2027, and more.')).toEqual(['phone: Then something.', 'Friday.', '1 January.', '2027.', 'phone: More.']);
    expect(read('We’ll remind you tomorrow at 6:30 pm.')).toEqual(['We’ll remind you.', 'Tomorrow.', '6:30 pm.']);
    expect(read('We’ll remind you on Friday 1 January at 6:30 pm.')).toEqual(['We’ll remind you.', 'Friday.', '1 January.', '6:30 pm.']);
  });

  it('leaves a line whole when none of it is recorded', () => {
    expect(read('Milk, eggs and a loaf.')).toEqual(['phone: Milk, eggs and a loaf.']);
  });
});
