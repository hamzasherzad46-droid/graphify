import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { MAX_PHOTOS, type MeDto, type PhotoDto } from '@undo/shared';
import { del, errorMessage, post, put } from '../lib/api';
import { mediaUrl } from '../lib/config';
import { Notice, Text } from '../ui/components';
import { Icon } from '../ui/icons';
import { radii, spacing, useColors } from '../ui/theme';

async function pickAndUpload(): Promise<MeDto | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [4, 5],
    quality: 0.85,
  });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = asset.file ?? (await (await fetch(asset.uri)).blob());
    form.append('photo', blob, asset.fileName ?? 'photo.jpg');
  } else {
    // React Native's FormData accepts a file descriptor object for local URIs.
    form.append('photo', {
      uri: asset.uri,
      name: asset.fileName ?? 'photo.jpg',
      type: asset.mimeType ?? 'image/jpeg',
    } as unknown as Blob);
  }
  return post<MeDto>('/v1/me/photos', form);
}

const STATUS_LABEL: Record<PhotoDto['status'], string> = {
  approved: '',
  pending: 'Waiting for review',
  rejected: 'Not approved',
};

export function PhotoManager({ me, onChange }: { me: MeDto; onChange: (me: MeDto) => void }) {
  const c = useColors();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<MeDto | null>) {
    setBusy(key);
    setError(null);
    try {
      const next = await fn();
      if (next) onChange(next);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const photos = me.photos;
  const slots = Array.from({ length: MAX_PHOTOS }, (_, i) => photos[i] ?? null);
  const hasPending = photos.some((p) => p.status === 'pending');

  return (
    <View>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {hasPending ? (
        <Notice tone="info">
          Photos marked “Waiting for review” are checked by our team before anyone else can see them. You can keep
          going in the meantime.
        </Notice>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {slots.map((photo, i) =>
          photo ? (
            <View key={photo.id} style={{ width: '31%', aspectRatio: 4 / 5 }}>
              <Image
                source={{ uri: mediaUrl(photo.thumbUrl) }}
                style={{ flex: 1, borderRadius: radii.card, backgroundColor: c.surface, opacity: photo.status === 'rejected' ? 0.4 : 1 }}
                contentFit="cover"
                accessibilityLabel={`Photo ${i + 1}${STATUS_LABEL[photo.status] ? `, ${STATUS_LABEL[photo.status]}` : ''}`}
              />
              {i === 0 ? (
                <View style={{ position: 'absolute', left: 6, top: 6, backgroundColor: c.highlight, borderRadius: radii.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
                  <Text variant="caption" color={c.onHighlight}>Main</Text>
                </View>
              ) : null}
              {photo.status !== 'approved' ? (
                <View style={{ position: 'absolute', left: 6, right: 6, bottom: 40, backgroundColor: c.surface, borderRadius: 8, padding: 4 }}>
                  <Text variant="caption" color={photo.status === 'rejected' ? c.danger : c.text}>
                    {STATUS_LABEL[photo.status]}
                    {photo.rejectionReason ? `: ${photo.rejectionReason}` : ''}
                  </Text>
                </View>
              ) : null}
              <View style={{ position: 'absolute', right: 6, bottom: 6, flexDirection: 'row', gap: 6 }}>
                {i > 0 ? (
                  <SmallButton
                    label="Make main photo"
                    icon="spark"
                    onPress={() =>
                      run(`main-${photo.id}`, () =>
                        put<MeDto>('/v1/me/photos/order', { photoIds: [photo.id, ...photos.filter((p) => p.id !== photo.id).map((p) => p.id)] }),
                      )
                    }
                  />
                ) : null}
                <SmallButton label="Remove photo" icon="trash" onPress={() => run(`del-${photo.id}`, () => del<MeDto>(`/v1/me/photos/${photo.id}`))} />
              </View>
            </View>
          ) : (
            <Pressable
              key={`empty-${i}`}
              accessibilityRole="button"
              accessibilityLabel="Add a photo"
              testID={i === photos.length ? 'add-photo' : undefined}
              disabled={busy !== null || i !== photos.length}
              onPress={() => run('upload', pickAndUpload)}
              style={{
                width: '31%',
                aspectRatio: 4 / 5,
                borderRadius: radii.card,
                borderWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: c.border,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: i === photos.length ? 1 : 0.4,
              }}
            >
              {busy === 'upload' && i === photos.length ? (
                <Text variant="caption" muted>Uploading…</Text>
              ) : (
                <Icon name="plus" color={c.textSecondary} />
              )}
            </Pressable>
          ),
        )}
      </View>
      <Text variant="caption" muted style={{ marginTop: spacing.md }}>
        JPEG, PNG or WebP, at least 200×200. We remove location and camera data from every photo.
      </Text>
    </View>
  );
}

function SmallButton({ label, icon, onPress }: { label: string; icon: 'trash' | 'spark'; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name={icon} size={16} color={c.text} />
    </Pressable>
  );
}
