import { useEffect, type ReactNode } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import type { SongDto } from '@undo/shared';
import { Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { radii, spacing, useColors } from '../../ui/theme';
import { currentPreviewUrl, playPreview, stopPreview, usePreview } from './preview';

/**
 * One song: Apple's cover art, the title and artist, a button that plays ten seconds of Apple's
 * preview, and a link to the song in Apple Music. `actions` go on the right (add, remove, move).
 */
export function SongRow({ song, actions, testID }: { song: SongDto; actions?: ReactNode; testID?: string }) {
  const c = useColors();
  const preview = usePreview();
  const mine = preview.url === song.previewUrl;
  const failed = preview.failedUrl === song.previewUrl;

  // Leaving the screen (or the card) stops its song, if it is still the one playing.
  useEffect(
    () => () => {
      if (currentPreviewUrl() === song.previewUrl) stopPreview();
    },
    [song.previewUrl],
  );

  const name = `${song.title} by ${song.artist}`;
  return (
    <View style={{ gap: spacing.xxs }} testID={testID}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mine ? `Stop the preview of ${name}` : `Play a 10-second preview of ${name}`}
          onPress={() => (mine ? stopPreview() : playPreview(song.previewUrl))}
          hitSlop={4}
          testID={testID ? `${testID}-play` : undefined}
          style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
        >
          <Image
            source={{ uri: song.artworkUrl }}
            style={{ width: 52, height: 52, borderRadius: radii.input, backgroundColor: c.surface }}
            accessibilityIgnoresInvertColors
          />
          <View
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: radii.input,
              backgroundColor: 'rgba(0,0,0,0.35)',
            }}
          >
            <Icon name={mine ? 'stop' : 'play'} size={22} color="#FFFFFF" filled />
          </View>
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="title" numberOfLines={1}>
            {song.title}
          </Text>
          <Text variant="secondary" muted numberOfLines={1}>
            {song.artist}
          </Text>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`Listen to ${name} on Apple Music`}
            onPress={() => void Linking.openURL(song.appleMusicUrl).catch(() => undefined)}
            hitSlop={6}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}
            testID={testID ? `${testID}-apple-music` : undefined}
          >
            <Text variant="caption" color={c.primary}>
              Listen on Apple Music
            </Text>
            <Icon name="external" size={12} color={c.primary} />
          </Pressable>
        </View>
        {actions}
      </View>
      {mine ? (
        <View
          style={{ height: 3, borderRadius: 2, backgroundColor: c.border, overflow: 'hidden' }}
          accessibilityLabel={preview.loading && preview.progress === 0 ? 'Loading preview' : undefined}
        >
          <View style={{ width: `${Math.round(preview.progress * 100)}%`, height: 3, backgroundColor: c.primary }} />
        </View>
      ) : failed ? (
        <Text variant="caption" muted>
          This preview couldn’t be played right now.
        </Text>
      ) : null}
    </View>
  );
}
