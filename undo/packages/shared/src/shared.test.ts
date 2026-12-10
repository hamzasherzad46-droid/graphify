import { describe, expect, it } from 'vitest';
import {
  ageOn,
  COUNTRIES,
  contrastRatio,
  displayDistanceKm,
  haversineKm,
  INTERESTS,
  isAdult,
  LANGUAGES,
  parseIsoDate,
  PreferencesInput,
  ProfileInput,
  RegisterInput,
  snapLocation,
  sortIntents,
  PROFILE_PROMPTS,
  promptQuestion,
  themes,
  isAppleArtworkUrl,
  isAppleMusicUrl,
  isApplePreviewUrl,
  itunesSearchUrl,
  musicMatch,
  songFromItunes,
} from './index';

describe('age', () => {
  it('rejects impossible dates', () => {
    expect(parseIsoDate('2001-02-29')).toBeNull();
    expect(parseIsoDate('2000-02-29')).not.toBeNull();
    expect(parseIsoDate('2000-13-01')).toBeNull();
    expect(parseIsoDate('20-01-01')).toBeNull();
  });
  it('computes whole years and the 18th birthday boundary', () => {
    const on = new Date(Date.UTC(2026, 11, 2));
    expect(ageOn('2008-12-02', on)).toBe(18);
    expect(ageOn('2008-12-03', on)).toBe(17);
    expect(isAdult('2008-12-02', on)).toBe(true);
    expect(isAdult('2008-12-03', on)).toBe(false);
  });
  it('treats 29 February birthdays as turning a year older on 1 March', () => {
    expect(ageOn('2008-02-29', new Date(Date.UTC(2026, 1, 28)))).toBe(17);
    expect(ageOn('2008-02-29', new Date(Date.UTC(2026, 2, 1)))).toBe(18);
  });
});

describe('location privacy', () => {
  it('snaps to a 0.01 degree grid without floating-point tails', () => {
    expect(snapLocation(51.507351, -0.127758)).toEqual({ lat: 51.51, lng: -0.13 });
  });
  it('never displays less than 1 km and rounds to whole kilometres', () => {
    expect(displayDistanceKm(0)).toBe(1);
    expect(displayDistanceKm(2.4)).toBe(2);
    expect(displayDistanceKm(2.6)).toBe(3);
  });
  it('computes great-circle distance', () => {
    // London to Paris is about 344 km
    expect(Math.round(haversineKm(51.5074, -0.1278, 48.8566, 2.3522))).toBeGreaterThan(330);
    expect(Math.round(haversineKm(51.5074, -0.1278, 48.8566, 2.3522))).toBeLessThan(350);
  });
});

describe('reference data', () => {
  it('has all ISO 3166-1 countries and unique codes', () => {
    expect(COUNTRIES).toHaveLength(249);
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(249);
  });
  it('has unique language codes and interest slugs', () => {
    expect(new Set(LANGUAGES.map((l) => l.code)).size).toBe(LANGUAGES.length);
    expect(new Set(INTERESTS.map((i) => i.slug)).size).toBe(INTERESTS.length);
  });
});

describe('schemas', () => {
  const profile = {
    displayName: 'Anne-Marie',
    bio: 'Bouldering, bad puns, better coffee.',
    gender: 'woman',
    intents: ['relationship', 'friends'],
    languages: ['en', 'fr'],
    interests: ['climbing', 'coffee', 'jazz'],
    countryCode: 'GB',
    city: 'London',
  };
  it('accepts a valid profile', () => {
    expect(ProfileInput.safeParse(profile).success).toBe(true);
  });
  it('rejects links in bios, unknown interests and duplicate languages', () => {
    expect(ProfileInput.safeParse({ ...profile, bio: 'see www.example.com' }).success).toBe(false);
    expect(ProfileInput.safeParse({ ...profile, interests: ['climbing', 'coffee', 'not_real'] }).success).toBe(false);
    expect(ProfileInput.safeParse({ ...profile, languages: ['en', 'en'] }).success).toBe(false);
  });
  it('takes one to three of the intent tags, without repeats', () => {
    expect(ProfileInput.safeParse({ ...profile, intents: ['casual'] }).success).toBe(true);
    expect(ProfileInput.safeParse({ ...profile, intents: ['relationship', 'casual', 'friends'] }).success).toBe(true);
    expect(ProfileInput.safeParse({ ...profile, intents: [] }).success).toBe(false);
    expect(ProfileInput.safeParse({ ...profile, intents: ['casual', 'casual'] }).success).toBe(false);
    expect(ProfileInput.safeParse({ ...profile, intents: ['dating'] }).success).toBe(false);
  });
  it('puts intent tags in the usual order', () => {
    expect(sortIntents(['friends', 'relationship', 'friends'])).toEqual(['relationship', 'friends']);
  });
  it('normalises email and enforces password length and terms', () => {
    const r = RegisterInput.safeParse({
      email: '  Sam@Example.COM ',
      password: 'correct horse battery',
      dateOfBirth: '1995-06-15',
      acceptTerms: true,
    });
    expect(r.success && r.data.email).toBe('sam@example.com');
    expect(
      RegisterInput.safeParse({ email: 'a@b.co', password: 'short', dateOfBirth: '1995-06-15', acceptTerms: true }).success,
    ).toBe(false);
    expect(
      RegisterInput.safeParse({ email: 'a@b.co', password: 'long enough pass', dateOfBirth: '1995-06-15', acceptTerms: false })
        .success,
    ).toBe(false);
  });
  it('validates preference ranges', () => {
    expect(PreferencesInput.safeParse({ seekGenders: ['man'], ageMin: 30, ageMax: 25, maxDistanceKm: 10 }).success).toBe(false);
    expect(PreferencesInput.safeParse({ seekGenders: ['man'], ageMin: 17, ageMax: 25, maxDistanceKm: 10 }).success).toBe(false);
    expect(PreferencesInput.safeParse({ seekGenders: ['man', 'woman'], ageMin: 25, ageMax: 35, maxDistanceKm: 10 }).success).toBe(true);
  });
});

describe('design tokens', () => {
  it('meets WCAG AA (4.5:1) for every text/background pair in both themes', () => {
    for (const [name, t] of Object.entries(themes)) {
      const pairs: Array<[string, string, string]> = [
        ['text on background', t.text, t.background],
        ['text on surface', t.text, t.surface],
        ['secondary text on background', t.textSecondary, t.background],
        ['secondary text on surface', t.textSecondary, t.surface],
        ['primary text on background', t.primaryText, t.background],
        ['on-primary on primary', t.onPrimary, t.primary],
        ['on-accent on accent', t.onAccent, t.accent],
        ['on-highlight on highlight', t.onHighlight, t.highlight],
        ['success on background', t.success, t.background],
        ['warning on background', t.warning, t.background],
        ['danger on background', t.danger, t.background],
      ];
      for (const [label, fg, bg] of pairs) {
        expect(contrastRatio(fg, bg), `${name}: ${label} (${fg} on ${bg})`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe('list validation messages', () => {
  it('uses the singular for one and the plural for more', () => {
    const none = PreferencesInput.safeParse({ seekGenders: [], ageMin: 25, ageMax: 35, maxDistanceKm: 50 });
    expect(none.success).toBe(false);
    expect(none.error?.issues[0]?.message).toBe('Choose at least 1 option');
    const twice = PreferencesInput.safeParse({ seekGenders: ['woman', 'woman'], ageMin: 25, ageMax: 35, maxDistanceKm: 50 });
    expect(twice.error?.issues[0]?.message).toBe('Each option can only be chosen once');
  });
});

describe('profile prompts', () => {
  it('has unique ids the database accepts, and questions short enough to show on a card', () => {
    const ids = PROFILE_PROMPTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PROFILE_PROMPTS) {
      expect(p.id).toMatch(/^[a-z_]{1,40}$/);
      expect(p.text.length).toBeLessThanOrEqual(60);
      expect(promptQuestion(p.id)).toBe(p.text);
    }
    expect(promptQuestion('nope')).toBeNull();
  });
});

describe('soundtrack', () => {
  // Trimmed from a real iTunes Search API result (GB store, December 2026).
  const result = {
    wrapperType: 'track',
    kind: 'song',
    artistId: 62820413,
    collectionId: 663097964,
    trackId: 663097965,
    artistName: 'Arctic Monkeys',
    collectionName: 'AM',
    trackName: 'Do I Wanna Know?',
    trackViewUrl: 'https://music.apple.com/gb/album/do-i-wanna-know/663097964?i=663097965&uo=4',
    previewUrl:
      'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/71/cb/ba/71cbbaa1-016b-0e73-dfc2-9f4ede9ddfc0/mzaf_16266777024198047150.plus.aac.p.m4a',
    artworkUrl100:
      'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/69/9c/b5/699cb5d6-115c-ff73-9d26-e57ea4350d72/887828031795.png/100x100bb.jpg',
    primaryGenreName: 'Alternative',
    trackPrice: 0.99,
  };

  it('reads a song from an iTunes search result, with larger cover art', () => {
    expect(songFromItunes(result)).toEqual({
      trackId: 663097965,
      artistId: 62820413,
      title: 'Do I Wanna Know?',
      artist: 'Arctic Monkeys',
      album: 'AM',
      genre: 'Alternative',
      artworkUrl:
        'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/69/9c/b5/699cb5d6-115c-ff73-9d26-e57ea4350d72/887828031795.png/300x300bb.jpg',
      previewUrl: result.previewUrl,
      appleMusicUrl: result.trackViewUrl,
    });
  });

  it('skips results that are not songs, have no preview, or link anywhere but Apple', () => {
    expect(songFromItunes({ ...result, kind: 'music-video' })).toBeNull();
    expect(songFromItunes({ ...result, previewUrl: undefined })).toBeNull();
    expect(songFromItunes({ ...result, previewUrl: 'https://example.com/a.m4a' })).toBeNull();
    expect(songFromItunes({ ...result, trackName: 'Free at www.example.com' })).toBeNull();
    expect(songFromItunes(null)).toBeNull();
    expect(songFromItunes('song')).toBeNull();
  });

  it('checks Apple links by host, without being fooled by look-alikes', () => {
    expect(isApplePreviewUrl(result.previewUrl)).toBe(true);
    expect(isApplePreviewUrl('https://audio-ssl.itunes.apple.com.evil.test/a.m4a')).toBe(false);
    expect(isApplePreviewUrl('https://audio-ssl.itunes.apple.com@evil.test/a.m4a')).toBe(false);
    expect(isApplePreviewUrl('https://audio-ssl.itunes.apple.com:444/a.m4a')).toBe(false);
    expect(isApplePreviewUrl('http://audio-ssl.itunes.apple.com/a.m4a')).toBe(false);
    expect(isAppleArtworkUrl('https://is5-ssl.mzstatic.com/image/x.jpg')).toBe(true);
    expect(isAppleArtworkUrl('https://mzstatic.com.evil.test/x.jpg')).toBe(false);
    expect(isAppleMusicUrl('https://music.apple.com/gb/album/x/1?i=2')).toBe(true);
    expect(isAppleMusicUrl('https://apple.com.evil.test/')).toBe(false);
  });

  it('builds the search address with the store country', () => {
    expect(itunesSearchUrl('  arctic monkeys & co ', 'GB')).toBe(
      'https://itunes.apple.com/search?term=arctic%20monkeys%20%26%20co&media=music&entity=song&limit=25&country=gb',
    );
    expect(itunesSearchUrl('x', '??', 5)).toContain('&limit=5&country=us');
  });

  const s = (trackId: number, artistId: number | null, artist: string, genre: string | null, title = `T${trackId}`) => ({
    trackId,
    artistId,
    title,
    artist,
    genre,
  });

  it('works out a music match the same way round both ways', () => {
    expect(musicMatch([], [s(1, 1, 'A', 'Pop')])).toBeNull();
    expect(musicMatch([s(1, 1, 'A', 'Pop')], [s(1, 1, 'A', 'Pop')])).toEqual({
      percent: 100,
      sharedSongs: ['T1'],
      sharedArtists: [],
      sharedGenres: [],
    });
    expect(musicMatch([s(1, 1, 'A', 'Pop')], [s(2, 2, 'B', 'Jazz')])?.percent).toBe(0);
    // Same genre only: 0.25 each way.
    expect(musicMatch([s(1, 1, 'A', 'Pop')], [s(2, 2, 'B', 'pop')])).toEqual({
      percent: 25,
      sharedSongs: [],
      sharedArtists: [],
      sharedGenres: ['Pop'],
    });
    // Same artist by name when Apple gave no artist id: 0.6.
    expect(musicMatch([s(1, null, 'Kai', 'Pop')], [s(2, null, ' kai ', 'Rock')])?.percent).toBe(60);
    const a = [s(1, 1, 'A', 'Pop'), s(2, 2, 'B', 'Rock')];
    const b = [s(1, 1, 'A', 'Pop'), s(3, 2, 'B', 'Rock'), s(4, 4, 'D', 'Jazz')];
    expect(musicMatch(a, b)?.percent).toBe(musicMatch(b, a)?.percent);
    expect(musicMatch(a, b)?.percent).toBe(67);
  });
});
