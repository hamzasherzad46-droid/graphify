import { useEffect, useRef } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, type AudioPlayer } from 'expo-audio';
import { mediaUrl } from '../../lib/config';
import { Icon } from '../../ui/icons';
import { Text } from '../../ui/components';
import { spacing, useColors } from '../../ui/theme';
import { clock, spokenLength } from './shared';

/** Only one voice message plays at a time. */
let current: AudioPlayer | null = null;
const BARS = 32;

/**
 * Play/pause, a waveform that fills as it plays, and the time. The recording is only fetched
 * when play is first pressed.
 */
export function VoicePlayer({
  url,
  durationMs,
  peaks,
  onPrimary = false,
  disabled = false,
  testID,
}: {
  /** A signed media link, or a local link while the recording is still uploading. */
  url: string;
  durationMs?: number;
  peaks?: number[];
  /** Drawn on the primary colour (your own messages). */
  onPrimary?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const c = useColors();
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const loaded = useRef<string | null>(null);
  const total = durationMs ?? (status.duration ? status.duration * 1000 : 0);
  const position = status.currentTime * 1000;
  const progress = total ? Math.min(1, position / total) : 0;

  useEffect(
    () => () => {
      if (current === player) current = null;
    },
    [player],
  );

  useEffect(() => {
    if (!status.didJustFinish) return;
    player.pause();
    void player.seekTo(0).catch(() => undefined);
  }, [status.didJustFinish, player]);

  function toggle() {
    if (status.playing) {
      player.pause();
      return;
    }
    if (current && current !== player) current.pause();
    current = player;
    if (Platform.OS !== 'web') void setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => undefined);
    const source = mediaUrl(url);
    if (loaded.current !== source) {
      player.replace({ uri: source });
      loaded.current = source;
    } else if (status.duration && status.currentTime >= status.duration - 0.05) {
      void player.seekTo(0).catch(() => undefined);
    }
    player.play();
  }

  const fg = onPrimary ? c.onPrimary : c.text;
  const bars = barsFrom(peaks ?? []);
  const shown = status.playing || position > 0 ? position : total;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, width: 220, maxWidth: '100%' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Pause voice message' : `Play voice message${total ? `, ${spokenLength(total)}` : ''}`}
        accessibilityState={{ disabled }}
        onPress={toggle}
        disabled={disabled}
        hitSlop={8}
        testID={testID}
        style={({ pressed }) => ({
          width: 36,
          height: 36,
          borderRadius: 18,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: onPrimary ? c.onPrimary : c.primary,
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        })}
      >
        <Icon name={status.playing ? 'pause' : 'play'} size={18} color={onPrimary ? c.primary : c.onPrimary} filled={!status.playing} />
      </Pressable>
      <View
        style={{ flex: 1, height: 28, flexDirection: 'row', alignItems: 'center', gap: 2 }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {bars.map((v, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: Math.max(3, (v / 100) * 28),
              borderRadius: 2,
              backgroundColor: fg,
              opacity: (i + 0.5) / bars.length <= progress ? 1 : 0.35,
            }}
          />
        ))}
      </View>
      <Text variant="caption" color={fg} style={{ minWidth: 34, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
        {clock(shown)}
      </Text>
    </View>
  );
}

/** Fits the stored loudness slices to the bars drawn (flat bars when there are none). */
function barsFrom(peaks: number[]): number[] {
  if (!peaks.length) return Array.from({ length: BARS }, () => 30);
  return Array.from({ length: BARS }, (_, b) => {
    const start = Math.floor((b * peaks.length) / BARS);
    const end = Math.max(start + 1, Math.floor(((b + 1) * peaks.length) / BARS));
    return Math.max(...peaks.slice(start, end));
  });
}
