import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AdminUserDetailDto, ApiErrorBody, MeDto, ReportDetailDto, SongInput } from '@undo/shared';
import { auth, createPerson, createTestContext, discover, json, type Person, type TestContext } from './helpers';

let t: TestContext;
let moderator: Person;
let cityCounter = 0;
beforeAll(async () => {
  t = await createTestContext();
  moderator = await createPerson(t, { city: 'Staffton', location: { lat: 79, lng: 0 } });
  await t.pool.query(`insert into staff_members (user_id, role) values ($1, 'moderator')`, [moderator.userId]);
});
afterAll(async () => {
  await t.close();
});

/** Two people who can see each other, in a town of their own. */
async function pair() {
  cityCounter += 1;
  const where = { city: `Songton ${cityCounter}`, location: { lat: -50 + cityCounter * 4, lng: 40 } };
  const a = await createPerson(t, { ...where, name: 'Ada', gender: 'woman', seekGenders: ['man'] });
  const b = await createPerson(t, { ...where, name: 'Ben', gender: 'man', seekGenders: ['woman'] });
  return { a, b };
}

/** A song shaped like the ones the app builds from Apple's search results. */
function song(trackId: number, artistId: number, title: string, artist: string, genre: string | null = 'Pop'): SongInput {
  return {
    trackId,
    artistId,
    title,
    artist,
    album: `${title} (Single)`,
    genre,
    artworkUrl: `https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/${trackId}/300x300bb.jpg`,
    previewUrl: `https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview/v4/aa/${trackId}/mzaf_${trackId}.plus.aac.p.m4a`,
    appleMusicUrl: `https://music.apple.com/gb/album/x/${trackId}?i=${trackId}&uo=4`,
  };
}

const save = (p: Person, songs: unknown) =>
  t.app.inject({ method: 'PUT', url: '/v1/me/soundtrack', headers: auth(p.token), payload: { songs } });

describe('soundtrack', () => {
  it('saves up to six songs in order and shows them on cards with a music match', async () => {
    const { a, b } = await pair();
    const res = await save(b, [song(1, 100, 'Blue', 'Kai'), song(2, 200, 'Green', 'Lia', 'Rock'), song(3, 300, 'Red', 'Mo', 'Jazz')]);
    expect(res.statusCode).toBe(200);
    expect(json<MeDto>(res).profile!.soundtrack.map((s) => s.title)).toEqual(['Blue', 'Green', 'Red']);
    expect(json<MeDto>(res).profile!.soundtrack[0]).toEqual(song(1, 100, 'Blue', 'Kai'));

    // Ada has no songs yet: Ben's songs show, with no match to work out.
    let card = (await discover(t, a)).cards.find((c) => c.userId === b.userId)!;
    expect(card.soundtrack.map((s) => s.trackId)).toEqual([1, 2, 3]);
    expect(card.musicMatch).toBeNull();

    // Same song (1), same artist (Lia), and nothing in common (Pop vs Rock and Jazz is a genre miss).
    await save(a, [song(1, 100, 'Blue', 'Kai'), song(9, 200, 'Teal', 'Lia', 'Rock')]);
    card = (await discover(t, a)).cards.find((c) => c.userId === b.userId)!;
    // Ada: 1 + 0.6 over 2 songs = 0.8. Ben: 1 + 0.6 + 0 over 3 = 0.533. Average 0.667.
    expect(card.musicMatch).toEqual({ percent: 67, sharedSongs: ['Blue'], sharedArtists: ['Lia'], sharedGenres: [] });
    // It reads the same from Ben's side.
    const back = (await discover(t, b)).cards.find((c) => c.userId === a.userId)!;
    expect(back.musicMatch?.percent).toBe(67);

    // Emptying the list removes it.
    const cleared = await save(b, []);
    expect(json<MeDto>(cleared).profile!.soundtrack).toEqual([]);
    card = (await discover(t, a)).cards.find((c) => c.userId === b.userId)!;
    expect(card.soundtrack).toEqual([]);
    expect(card.musicMatch).toBeNull();
  });

  it('only accepts songs whose links all point at Apple, at most six, each once', async () => {
    const { a } = await pair();
    const ok = song(5, 50, 'Ok', 'Fine');
    const bad = async (s: unknown, field?: string) => {
      const res = await save(a, Array.isArray(s) ? s : [s]);
      expect(res.statusCode).toBe(400);
      const body = json<ApiErrorBody>(res);
      expect(body.error.code).toBe('validation_error');
      if (field) expect(Object.keys(body.error.fields ?? {}).some((k) => k.endsWith(field))).toBe(true);
    };
    await bad({ ...ok, previewUrl: 'https://example.com/my-own-recording.m4a' }, 'previewUrl');
    await bad({ ...ok, previewUrl: 'http://audio-ssl.itunes.apple.com/itunes-assets/x.m4a' }, 'previewUrl');
    await bad({ ...ok, previewUrl: 'https://audio-ssl.itunes.apple.com@example.com/x.m4a' }, 'previewUrl');
    await bad({ ...ok, previewUrl: 'https://audio-ssl.itunes.apple.com.example.com/x.m4a' }, 'previewUrl');
    await bad({ ...ok, previewUrl: 'https://audio-ssl.itunes.apple.com:8443/x.m4a' }, 'previewUrl');
    await bad({ ...ok, artworkUrl: 'https://images.example.com/cover.jpg' }, 'artworkUrl');
    await bad({ ...ok, appleMusicUrl: 'https://example.com/buy' }, 'appleMusicUrl');
    await bad({ ...ok, title: 'Visit www.example.com' }, 'title');
    await bad({ ...ok, title: '   ' }, 'title');
    await bad({ ...ok, trackId: -1 }, 'trackId');
    await bad([ok, ok]);
    await bad([1, 2, 3, 4, 5, 6, 7].map((n) => song(n, n, `S${n}`, 'A')));
    expect(json<MeDto>(await t.app.inject({ method: 'GET', url: '/v1/me', headers: auth(a.token) })).profile!.soundtrack).toEqual([]);
    expect((await save(a, [1, 2, 3, 4, 5, 6].map((n) => song(n, n, `S${n}`, 'A')))).statusCode).toBe(200);
  });

  it('is in the data export and kept as report evidence; moderators see it on the account; deleted with the account', async () => {
    const { a, b } = await pair();
    await save(b, [song(7, 70, 'Loud', 'Band')]);
    const exp = json<{ profile: MeDto['profile'] }>(await t.app.inject({ method: 'GET', url: '/v1/me/export', headers: auth(b.token) }));
    expect(exp.profile!.soundtrack.map((s) => s.title)).toEqual(['Loud']);

    const report = await t.app.inject({
      method: 'POST',
      url: '/v1/reports',
      headers: auth(a.token),
      payload: { userId: b.userId, category: 'harassment', context: 'profile', details: 'Offensive song choice on their profile' },
    });
    expect(report.statusCode).toBe(201);
    await save(b, [song(8, 80, 'Quiet', 'Duo')]);
    const { reportId } = json<{ reportId: string }>(report);
    const detail = json<ReportDetailDto>(
      await t.app.inject({ method: 'GET', url: `/v1/admin/reports/${reportId}`, headers: auth(moderator.token) }),
    );
    expect(detail.snapshot.songs).toEqual(['Loud by Band']);
    const user = json<AdminUserDetailDto>(
      await t.app.inject({ method: 'GET', url: `/v1/admin/users/${b.userId}`, headers: auth(moderator.token) }),
    );
    expect(user.profile!.songs).toEqual(['Quiet by Duo']);

    const del = await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: auth(b.token), payload: { password: b.password } });
    expect(del.statusCode).toBe(204);
    expect((await t.pool.query(`select 1 from profile_songs where user_id = $1`, [b.userId])).rowCount).toBe(0);
  });
});
