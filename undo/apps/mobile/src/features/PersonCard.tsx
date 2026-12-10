import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import {
  COUNTRIES,
  INTENT_TAG_LABELS,
  LANGUAGES,
  interestLabel,
  type DiscoveryCardDto,
  type PersonCardDto,
} from '@undo/shared';
import { mediaUrl } from '../lib/config';
import { Chip, ChipRow, Text } from '../ui/components';
import { Icon } from '../ui/icons';
import { SongRow } from './soundtrack/SongRow';
import { radii, spacing, useColors } from '../ui/theme';

const languageNames = new Map(LANGUAGES.map((l) => [l.code, l.name]));
const countryNames = new Map(COUNTRIES.map((x) => [x.code, x.name]));

export function PersonCard({ person }: { person: PersonCardDto | DiscoveryCardDto }) {
  const c = useColors();
  const [photoIndex, setPhotoIndex] = useState(0);
  const photos = person.photos;
  const photo = photos[Math.min(photoIndex, photos.length - 1)];
  const reasons = 'reasons' in person ? person.reasons : [];
  const shared = new Set('sharedInterests' in person ? person.sharedInterests : []);
  const place = [person.city, countryNames.get(person.countryCode)].filter(Boolean).join(', ');

  return (
    <View style={{ gap: spacing.lg }}>
      <View style={{ aspectRatio: 4 / 5, borderRadius: radii.sheet, overflow: 'hidden', backgroundColor: c.surface }}>
        {photo ? (
          <Image
            source={{ uri: mediaUrl(photo.url) }}
            style={{ flex: 1 }}
            contentFit="cover"
            transition={180}
            accessibilityLabel={`Photo ${photoIndex + 1} of ${photos.length} of ${person.displayName}`}
          />
        ) : person.photosHidden ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.xl }} testID="photos-hidden">
            <Icon name="eyeOff" size={40} color={c.textSecondary} />
            <Text muted style={{ textAlign: 'center' }}>
              Blind date: photos stay hidden until after you meet, and only if you both choose to reveal them.
            </Text>
          </View>
        ) : null}
        {photos.length > 1 ? (
          <>
            <View style={{ position: 'absolute', top: 10, left: 12, right: 12, flexDirection: 'row', gap: 4 }}>
              {photos.map((p, i) => (
                <View key={p.id} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i === photoIndex ? '#FFFFFF' : 'rgba(255,255,255,0.45)' }} />
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous photo"
              onPress={() => setPhotoIndex((i) => Math.max(0, i - 1))}
              style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '35%' }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next photo"
              onPress={() => setPhotoIndex((i) => Math.min(photos.length - 1, i + 1))}
              style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '35%' }}
            />
          </>
        ) : null}
      </View>

      <View style={{ gap: spacing.xxs }}>
        <Text variant="displayM" accessibilityRole="header">
          {person.displayName}, {person.age}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexWrap: 'wrap' }}>
          <Icon name="pin" size={16} color={c.textSecondary} />
          <Text variant="secondary" muted>
            {person.distanceKm !== null ? `${person.distanceKm} km away · ` : ''}
            {place}
          </Text>
          {person.activeRecently ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.success }} />
              <Text variant="secondary" muted>
                Active today
              </Text>
            </View>
          ) : null}
        </View>
        <Text variant="secondary" muted>
          {person.intents.map((tag) => INTENT_TAG_LABELS[tag]).join(' · ')}
        </Text>
        {person.voiceFirst ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }} testID="card-voice-first">
            <Icon name="mic" size={16} color={c.textSecondary} />
            <Text variant="secondary" muted>
              Voice First: say hi with a voice note
            </Text>
          </View>
        ) : null}
      </View>

      {reasons.length ? (
        <View style={{ backgroundColor: c.highlight, borderRadius: radii.card, padding: spacing.md, gap: spacing.xxs }}>
          <Text variant="overline" color={c.onHighlight}>
            Why you’re seeing {person.displayName}
          </Text>
          {reasons.map((r) => (
            <Text key={r} variant="secondary" color={c.onHighlight}>
              {r}
            </Text>
          ))}
        </View>
      ) : null}

      {person.bio ? <Text>{person.bio}</Text> : null}

      {person.prompts.map((p) => (
        <View
          key={p.promptId}
          style={{ backgroundColor: c.surface, borderRadius: radii.card, borderWidth: 1, borderColor: c.border, padding: spacing.md, gap: spacing.xxs }}
          testID={`card-prompt-${p.promptId}`}
        >
          <Text variant="secondary" muted>
            {p.question}
          </Text>
          <Text variant="title">{p.answer}</Text>
        </View>
      ))}

      {person.soundtrack.length ? (
        <View style={{ gap: spacing.sm }} testID="card-soundtrack">
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
            <Text variant="overline" muted>
              Soundtrack
            </Text>
            {person.musicMatch ? (
              <View
                style={{ backgroundColor: c.highlight, borderRadius: radii.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 }}
                testID="card-music-match"
              >
                <Text variant="caption" color={c.onHighlight}>
                  Music match {person.musicMatch.percent}%
                </Text>
              </View>
            ) : null}
          </View>
          {musicReasons(person.musicMatch).map((line) => (
            <Text key={line} variant="secondary" muted>
              {line}
            </Text>
          ))}
          {person.soundtrack.map((song) => (
            <SongRow key={song.trackId} song={song} testID={`card-song-${song.trackId}`} />
          ))}
        </View>
      ) : null}

      <View style={{ gap: spacing.xs }}>
        <Text variant="overline" muted>
          Interests
        </Text>
        <ChipRow>
          {person.interests.map((slug) => (
            <Chip key={slug} label={interestLabel(slug)} tone={shared.has(slug) ? 'highlight' : 'default'} />
          ))}
        </ChipRow>
      </View>

      <View style={{ gap: spacing.xs }}>
        <Text variant="overline" muted>
          Speaks
        </Text>
        <Text variant="secondary">{person.languages.map((l) => languageNames.get(l) ?? l).join(', ')}</Text>
      </View>
    </View>
  );
}

/** Plain words for what the music match found, at most two lines. */
function musicReasons(m: PersonCardDto['musicMatch']): string[] {
  if (!m) return [];
  const list = (xs: string[]) => (xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, 2).join(', ')} and ${xs.length - 2} more`);
  const out: string[] = [];
  if (m.sharedSongs.length) out.push(`You both picked ${list(m.sharedSongs.map((t) => `“${t}”`))}`);
  if (m.sharedArtists.length) out.push(`You both like ${list(m.sharedArtists)}`);
  if (out.length < 2 && m.sharedGenres.length) out.push(`You both like ${list(m.sharedGenres)} music`);
  if (!out.length) out.push('No songs, artists or genres in common yet');
  return out.slice(0, 2);
}
