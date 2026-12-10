import { useQuery } from '@tanstack/react-query';
import { itunesSearchUrl, songFromItunes, type SongInput } from '@undo/shared';

/**
 * Song search, straight from this device to Apple's iTunes Search API (never through UNDO's
 * server: Apple limits each address to roughly 20 searches a minute, so one server searching for
 * everyone would soon be refused). Each search is remembered for a day, and this device keeps
 * itself well under Apple's limit.
 */
const PER_MINUTE = 15;
const DAY_MS = 24 * 60 * 60 * 1000;
const recent: number[] = [];

export class SearchError extends Error {}

/** Takes one search from this minute's allowance, or says how long to wait. */
function takeSearch(): void {
  const now = Date.now();
  while (recent.length && now - recent[0]! > 60_000) recent.shift();
  if (recent.length >= PER_MINUTE) {
    const wait = Math.ceil((60_000 - (now - recent[0]!)) / 1000);
    throw new SearchError(`That’s a lot of searches in a minute. Try again in ${wait} second${wait === 1 ? '' : 's'}.`);
  }
  recent.push(now);
}

async function search(term: string, country: string): Promise<SongInput[]> {
  takeSearch();
  let res: Response;
  try {
    res = await fetch(itunesSearchUrl(term, country));
  } catch {
    throw new SearchError('Apple’s song search couldn’t be reached. Check your connection and try again.');
  }
  if (res.status === 403 || res.status === 429) {
    throw new SearchError('Apple’s song search is busy right now. Wait a minute and try again.');
  }
  if (!res.ok) throw new SearchError('Apple’s song search didn’t answer properly. Try again in a moment.');
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new SearchError('Apple’s song search didn’t answer properly. Try again in a moment.');
  }
  const results = (body as { results?: unknown[] } | null)?.results;
  if (!Array.isArray(results)) return [];
  const seen = new Set<number>();
  const songs: SongInput[] = [];
  for (const r of results) {
    const song = songFromItunes(r);
    if (song && !seen.has(song.trackId)) {
      seen.add(song.trackId);
      songs.push(song);
    }
  }
  return songs;
}

/** Searches once the words have settled; the same words in the same store aren't searched again for a day. */
export function useSongSearch(term: string, country: string) {
  const key = term.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
  return useQuery({
    queryKey: ['itunes-search', country.toLowerCase(), key],
    queryFn: () => search(key, country),
    enabled: key.length >= 2,
    staleTime: DAY_MS,
    gcTime: DAY_MS,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
