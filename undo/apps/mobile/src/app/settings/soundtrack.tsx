import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { MAX_SOUNDTRACK_SONGS, type MeDto, type SongDto } from '@undo/shared';
import { errorMessage, put } from '../../lib/api';
import { useMe, useSession } from '../../lib/session';
import { Button, Field, Header, IconButton, Notice, Screen, Section, Text } from '../../ui/components';
import { ConfirmSheet } from '../../ui/Sheet';
import { goBack } from '../../features/navigation';
import { SongRow } from '../../features/soundtrack/SongRow';
import { SearchError, useSongSearch } from '../../features/soundtrack/search';
import { stopPreview } from '../../features/soundtrack/preview';
import { spacing, useColors } from '../../ui/theme';

const sameSongs = (a: SongDto[], b: SongDto[]) => a.length === b.length && a.every((s, i) => s.trackId === b[i]!.trackId);

export default function Soundtrack() {
  const me = useMe();
  const { setMe } = useSession();
  const c = useColors();
  const saved = me.profile?.soundtrack ?? [];
  const [songs, setSongs] = useState<SongDto[]>(saved);
  const [term, setTerm] = useState('');
  const [settled, setSettled] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // Search once typing pauses, so each word typed isn't a separate search.
  useEffect(() => {
    const t = setTimeout(() => setSettled(term), 450);
    return () => clearTimeout(t);
  }, [term]);
  const search = useSongSearch(settled, me.profile?.countryCode ?? 'US');

  const changed = !sameSongs(songs, saved);
  const full = songs.length >= MAX_SOUNDTRACK_SONGS;
  const chosen = new Set(songs.map((s) => s.trackId));

  function edit(next: SongDto[]) {
    setSongs(next);
    setJustSaved(false);
    setError(null);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const next = await put<MeDto>('/v1/me/soundtrack', { songs });
      setMe(next);
      setSongs(next.profile?.soundtrack ?? []);
      setJustSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function back() {
    if (changed) setLeaving(true);
    else {
      stopPreview();
      goBack();
    }
  }

  const results = search.data ?? [];
  return (
    <Screen
      footer={
        <View style={{ gap: spacing.sm }}>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {justSaved && !changed ? <Notice tone="success">Saved. Your soundtrack is on your profile.</Notice> : null}
          <Button label="Save soundtrack" onPress={() => void save()} loading={busy} disabled={!changed} testID="save-soundtrack" />
        </View>
      }
    >
      <Header title="Soundtrack" onBack={back} />
      <Text muted style={{ marginBottom: spacing.lg }}>
        Up to {MAX_SOUNDTRACK_SONGS} songs that say something about you. People who see your profile can play 10 seconds of each (Apple’s own
        preview; nothing is uploaded) and see how close your music is to theirs. Song search, previews and cover art come from Apple.
      </Text>

      <Section title={`Your songs · ${songs.length}/${MAX_SOUNDTRACK_SONGS}`}>
        {songs.length ? (
          <View style={{ gap: spacing.md }}>
            {songs.map((s, i) => (
              <SongRow
                key={s.trackId}
                song={s}
                testID={`my-song-${s.trackId}`}
                actions={
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                    {i > 0 ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Move ${s.title} up`}
                        onPress={() => edit([...songs.slice(0, i - 1), s, songs[i - 1]!, ...songs.slice(i + 1)])}
                        hitSlop={8}
                        testID={`song-up-${s.trackId}`}
                      >
                        <Text variant="secondary" color={c.primary}>
                          Move up
                        </Text>
                      </Pressable>
                    ) : null}
                    <IconButton
                      icon="trash"
                      label={`Remove ${s.title}`}
                      size={36}
                      tone="plain"
                      onPress={() => edit(songs.filter((x) => x.trackId !== s.trackId))}
                      testID={`song-remove-${s.trackId}`}
                    />
                  </View>
                }
              />
            ))}
          </View>
        ) : (
          <Text muted>No songs yet. Search below to add some.</Text>
        )}
      </Section>

      <Section title="Add songs">
        <Field
          label="Find a song"
          placeholder="Song or artist"
          value={term}
          onChangeText={setTerm}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          onSubmitEditing={() => setSettled(term)}
          maxLength={100}
          testID="song-search"
        />
        {full ? (
          <Notice>
            You have {MAX_SOUNDTRACK_SONGS} songs. Remove one to add another.
          </Notice>
        ) : null}
        {settled.trim().length < 2 ? null : search.isLoading ? (
          <Text muted testID="song-searching">
            Searching Apple Music…
          </Text>
        ) : search.error ? (
          <Notice tone="warning">
            {search.error instanceof SearchError ? search.error.message : 'Apple’s song search didn’t work. Try again in a moment.'}
          </Notice>
        ) : results.length === 0 ? (
          <Text muted testID="song-no-results">
            No songs found for “{settled.trim()}”.
          </Text>
        ) : (
          <View style={{ gap: spacing.md, marginTop: spacing.sm }}>
            {results.map((s) => {
              const added = chosen.has(s.trackId);
              return (
                <SongRow
                  key={s.trackId}
                  song={s}
                  testID={`result-${s.trackId}`}
                  actions={
                    <IconButton
                      icon={added ? 'check' : 'plus'}
                      label={added ? `${s.title} is on your soundtrack` : `Add ${s.title}`}
                      size={40}
                      tone={added ? 'plain' : 'surface'}
                      disabled={added || full}
                      onPress={() => edit([...songs, s])}
                      testID={`song-add-${s.trackId}`}
                    />
                  }
                />
              );
            })}
          </View>
        )}
      </Section>

      <ConfirmSheet
        visible={leaving}
        title="Leave without saving?"
        message="The changes to your soundtrack haven’t been saved."
        confirmLabel="Leave without saving"
        danger
        onConfirm={() => {
          setLeaving(false);
          stopPreview();
          goBack();
        }}
        onCancel={() => setLeaving(false)}
      />
    </Screen>
  );
}
