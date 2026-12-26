import { describe, expect, it } from 'vitest';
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
