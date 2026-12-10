import { z } from 'zod';
import { LINK_PATTERN } from './schemas';

// Soundtrack: up to six songs on a profile, found with Apple's iTunes Search API. The app searches
// Apple directly (Apple limits searches per address, so the server never does it for everyone);
// the server stores what the app picked and checks that every link points at Apple. Nobody uploads
// audio: songs play Apple's own preview, for at most ten seconds.

export const MAX_SOUNDTRACK_SONGS = 6;
/** How much of Apple's preview clip plays. */
export const SONG_PREVIEW_MS = 10_000;
/** Apple's iTunes Search API. */
export const ITUNES_SEARCH_URL = 'https://itunes.apple.com/search';

/**
 * Whether `value` is a plain https:// address on a host matching `host`: no user name, password
 * or port, and no spaces. Checked by hand because the URL class isn't complete in React Native.
 */
function httpsHost(value: string, host: RegExp): boolean {
  const m = /^https:\/\/([A-Za-z0-9.-]+)(\/[^\s]*)?$/.exec(value);
  return !!m && host.test(m[1]!.toLowerCase());
}

/** Apple's 30-second preview clips. */
export const isApplePreviewUrl = (v: string) => httpsHost(v, /^audio-ssl\.itunes\.apple\.com$/);
/** Cover art on Apple's image servers (is1-ssl.mzstatic.com and its siblings). */
export const isAppleArtworkUrl = (v: string) => httpsHost(v, /^is[1-5]-ssl\.mzstatic\.com$/);
/** The song's page in Apple Music. */
export const isAppleMusicUrl = (v: string) => httpsHost(v, /^(music|itunes)\.apple\.com$/);

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((v) => !LINK_PATTERN.test(v), 'Links are not allowed');
const appleId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const url = (check: (v: string) => boolean, message: string) => z.string().max(1000).refine(check, message);

export const SongInput = z.object({
  trackId: appleId,
  artistId: appleId.nullable(),
  title: text(300),
  artist: text(300),
  album: text(300).nullable(),
  genre: text(80).nullable(),
  artworkUrl: url(isAppleArtworkUrl, 'Cover art must come from Apple'),
  previewUrl: url(isApplePreviewUrl, 'Previews must come from Apple'),
  appleMusicUrl: url(isAppleMusicUrl, 'The song link must go to Apple Music'),
});
export type SongInput = z.infer<typeof SongInput>;

export const SoundtrackInput = z.object({
  songs: z
    .array(SongInput)
    .max(MAX_SOUNDTRACK_SONGS, `Choose at most ${MAX_SOUNDTRACK_SONGS} songs`)
    .refine((a) => new Set(a.map((s) => s.trackId)).size === a.length, 'Each song can only be added once'),
});
export type SoundtrackInput = z.infer<typeof SoundtrackInput>;

/** A song as stored and shown. */
export type SongDto = SongInput;

/**
 * One result from the iTunes Search API as a song for a soundtrack, or null when it isn't a song
 * with a preview, cover art and an Apple Music link (or fails the checks the server makes).
 */
export function songFromItunes(result: unknown): SongInput | null {
  if (!result || typeof result !== 'object') return null;
  const r = result as Record<string, unknown>;
  if (r.wrapperType !== 'track' || r.kind !== 'song') return null;
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);
  const art = str(r.artworkUrl100);
  const parsed = SongInput.safeParse({
    trackId: r.trackId,
    artistId: typeof r.artistId === 'number' ? r.artistId : null,
    title: str(r.trackName),
    artist: str(r.artistName),
    album: str(r.collectionName),
    genre: str(r.primaryGenreName),
    // Apple serves any size by changing the last part of the address.
    artworkUrl: art ? art.replace(/\/100x100bb\.(jpg|png)$/, '/300x300bb.$1') : null,
    previewUrl: str(r.previewUrl),
    appleMusicUrl: str(r.trackViewUrl),
  });
  return parsed.success ? parsed.data : null;
}

/** The address the app searches. Country decides which store's catalogue (and links) are used. */
export function itunesSearchUrl(term: string, countryCode: string, limit = 25): string {
  const country = /^[A-Za-z]{2}$/.test(countryCode) ? countryCode.toLowerCase() : 'us';
  return `${ITUNES_SEARCH_URL}?term=${encodeURIComponent(term.trim())}&media=music&entity=song&limit=${limit}&country=${country}`;
}

export interface MusicMatch {
  /** 0 to 100. */
  percent: number;
  /** Songs on both soundtracks (titles). */
  sharedSongs: string[];
  /** Artists on both, not counting those already covered by a shared song. */
  sharedArtists: string[];
  /** Genres on both, not counting those already covered above. */
  sharedGenres: string[];
}

type MatchSong = Pick<SongInput, 'trackId' | 'artistId' | 'title' | 'artist' | 'genre'>;

const norm = (v: string) => v.trim().toLocaleLowerCase();
const artistKey = (s: MatchSong) => (s.artistId !== null ? `id:${s.artistId}` : `name:${norm(s.artist)}`);

/** How close one list is to the other: each song scores 1 (same song), 0.6 (same artist), 0.25 (same genre) or 0. */
function closeness(from: MatchSong[], to: MatchSong[]): number {
  const tracks = new Set(to.map((s) => s.trackId));
  const artists = new Set(to.map(artistKey));
  const genres = new Set(to.flatMap((s) => (s.genre ? [norm(s.genre)] : [])));
  const total = from.reduce((sum, s) => {
    if (tracks.has(s.trackId)) return sum + 1;
    if (artists.has(artistKey(s))) return sum + 0.6;
    if (s.genre && genres.has(norm(s.genre))) return sum + 0.25;
    return sum;
  }, 0);
  return total / from.length;
}

/**
 * Music match between two soundtracks, the same whichever way round: the average of how close
 * each list is to the other. Null unless both people have at least one song.
 */
export function musicMatch(a: MatchSong[], b: MatchSong[]): MusicMatch | null {
  if (!a.length || !b.length) return null;
  const percent = Math.round(((closeness(a, b) + closeness(b, a)) / 2) * 100);

  const bTracks = new Set(b.map((s) => s.trackId));
  const sharedTracks = a.filter((s) => bTracks.has(s.trackId));
  const covered = new Set(sharedTracks.map(artistKey));
  const bArtists = new Set(b.map(artistKey));
  const sharedArtists: string[] = [];
  for (const s of a) {
    const key = artistKey(s);
    if (bArtists.has(key) && !covered.has(key)) {
      covered.add(key);
      sharedArtists.push(s.artist);
    }
  }
  const coveredGenres = new Set(
    [...a, ...b].filter((s) => covered.has(artistKey(s)) && s.genre).map((s) => norm(s.genre!)),
  );
  const bGenres = new Set(b.flatMap((s) => (s.genre ? [norm(s.genre)] : [])));
  const sharedGenres: string[] = [];
  for (const s of a) {
    if (!s.genre) continue;
    const g = norm(s.genre);
    if (bGenres.has(g) && !coveredGenres.has(g)) {
      coveredGenres.add(g);
      sharedGenres.push(s.genre);
    }
  }
  return { percent, sharedSongs: sharedTracks.map((s) => s.title), sharedArtists, sharedGenres };
}
