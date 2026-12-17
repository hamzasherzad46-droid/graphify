import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Button, Card, PressableScale, Row, Segmented } from './ui';
import { actions, getState, photoPausedUntil, useApp } from '@/store';
import { checkPhoto, photoChecksOnline, pickPhoto, REJECT_TITLE } from '@/lib/photo';
import { showToast } from '@/lib/toast';
import { colors, radius, space, type } from '@/lib/theme';

type Turned = { title: string; reason: string };

/** Choosing, checking and saving a profile photo. Shared by the avatar and the photo card. */
export function usePhotoFlow() {
  const [busy, setBusy] = useState(false);
  const [turned, setTurned] = useState<Turned | null>(null);
  const [error, setError] = useState('');

  const choose = async () => {
    setError('');
    if (photoPausedUntil(getState())) return;
    let picked;
    try {
      picked = await pickPhoto();
    } catch {
      return setError('That photo couldn’t be opened. Try a different one.');
    }
    if (!picked) return;
    setTurned(null);
    setBusy(true);
    const verdict = await checkPhoto(picked.base64);
    setBusy(false);
    if (verdict.result === 'busy') return setError(verdict.reason);
    if (verdict.result === 'rejected') {
      actions.addPhotoStrike();
      return setTurned({ title: REJECT_TITLE[verdict.category] || REJECT_TITLE.other, reason: verdict.reason });
    }
    // Only a photo the server passed is 'checked'. Anything else waits, visible to you alone.
    const status = verdict.result === 'ok' ? 'checked' : 'waiting';
    actions.setPhoto({ uri: picked.uri, status, at: Date.now() });
    showToast({ title: 'Photo updated', body: status === 'checked' ? 'It passed the safety check.' : 'Only you can see it until it’s been checked.' });
  };

  const remove = () => {
    actions.setPhoto(undefined);
    setTurned(null);
  };

  return { busy, turned, error, choose, remove, dismiss: () => setTurned(null) };
}

/** The big avatar on your profile, with a camera badge and a spinner while checking. */
export function EditableAvatar({ flow, size = 96 }: { flow: ReturnType<typeof usePhotoFlow>; size?: number }) {
  const s = useApp();
  return (
    <PressableScale onPress={flow.choose} disabled={flow.busy} accessibilityRole="button" accessibilityLabel="Change profile photo">
      <View>
        <Avatar name={s.profile.name || 'You'} color={colors.lavenderInk} size={size} photo={s.profile.photo?.uri} />
        {flow.busy && (
          <View style={{ position: 'absolute', inset: 0, borderRadius: size / 2, backgroundColor: 'rgba(11,15,28,0.55)', alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color="#fff" />
          </View>
        )}
        <View
          style={{
            position: 'absolute',
            right: -2,
            bottom: -2,
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: colors.navy,
            borderWidth: 3,
            borderColor: colors.bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="camera" size={14} color={colors.white} />
        </View>
      </View>
    </PressableScale>
  );
}

const RULES = [
  'No nudity or sexual content',
  'No racism, hate symbols or slurs',
  'No violence, gore or threats',
  'No terrorist or extremist content',
  'No weapons, drugs or self-harm',
  'Nothing that mocks or targets someone',
];

/** The photo card on your profile: status, who sees it, the rules, and what happened if it was turned down. */
export function PhotoCard({ flow }: { flow: ReturnType<typeof usePhotoFlow> }) {
  const s = useApp();
  const photo = s.profile.photo;
  const paused = photoPausedUntil(s);
  const [showRules, setShowRules] = useState(!photo);
  const visibility = s.profile.photoVisibility || 'friends';

  return (
    <>
      {flow.turned && (
        <Card style={{ backgroundColor: colors.dangerSoft, borderColor: colors.danger, marginBottom: space.md }}>
          <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
            <Ionicons name="hand-left" size={20} color={colors.danger} />
            <View style={{ flex: 1 }}>
              <Text style={[type.bodyStrong, { color: colors.danger }]}>{flow.turned.title}</Text>
              <Text style={[type.caption, { marginTop: 2, color: colors.ink }]}>{flow.turned.reason} It wasn’t saved and nobody saw it.</Text>
              <Text style={[type.caption, { marginTop: space.sm }]}>
                Photos that break the rules are logged against your account. After 3 in a day, photo uploads pause for 24 hours.
              </Text>
            </View>
          </Row>
        </Card>
      )}

      <Card style={{ padding: space.lg }}>
        <Row gap={space.md}>
          <View style={{ flex: 1 }}>
            <Text style={type.bodyStrong}>{photo ? 'Your photo' : 'Add a profile photo'}</Text>
            <Row gap={6} style={{ marginTop: 2 }}>
              {photo ? (
                <>
                  <Ionicons
                    name={photo.status === 'checked' ? 'shield-checkmark' : 'time-outline'}
                    size={13}
                    color={photo.status === 'checked' ? colors.success : colors.warning}
                  />
                  <Text style={[type.caption, { flex: 1 }]}>
                    {photo.status === 'checked' ? 'Passed the safety check' : 'Only you can see it until it’s checked'}
                  </Text>
                </>
              ) : (
                <Text style={[type.caption, { flex: 1 }]}>Every photo is checked before anyone else can see it.</Text>
              )}
            </Row>
          </View>
        </Row>

        {paused ? (
          <Text style={[type.caption, { marginTop: space.md, color: colors.danger }]}>
            Photos broke the rules 3 times today, so uploads are paused until {new Date(paused).toLocaleString('en-GB', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}.
          </Text>
        ) : (
          <Row gap={space.sm} style={{ marginTop: space.md }}>
            <Button label={flow.busy ? 'Checking…' : photo ? 'Change' : 'Choose photo'} icon="image-outline" small loading={flow.busy} style={{ flex: 1 }} onPress={flow.choose} />
            {photo && <Button label="Remove" small variant="ghost" style={{ flex: 1 }} onPress={flow.remove} />}
          </Row>
        )}
        {flow.error ? <Text style={[type.caption, { marginTop: space.sm, color: colors.danger }]}>{flow.error}</Text> : null}

        <Text style={[type.micro, { marginTop: space.lg, marginBottom: 8 }]}>Who can see it</Text>
        <Segmented
          options={['Friends', 'Everyone']}
          value={visibility === 'everyone' ? 'Everyone' : 'Friends'}
          onChange={(v) => actions.setPhotoVisibility(v === 'Everyone' ? 'everyone' : 'friends')}
        />
        <Text style={[type.caption, { marginTop: 6 }]}>
          {visibility === 'friends' ? 'Only your friends see your photo. Everyone else sees your initials.' : 'Students on UniCircle can see your photo.'}
        </Text>

        <PressableScale onPress={() => setShowRules(!showRules)} hitSlop={12} accessibilityRole="button" style={{ marginTop: space.lg }}>
          <Row gap={6}>
            <Ionicons name="shield-outline" size={14} color={colors.blue} />
            <Text style={[type.caption, { color: colors.blue, fontWeight: '700', flex: 1 }]}>Photo rules</Text>
            <Ionicons name={showRules ? 'chevron-up' : 'chevron-down'} size={14} color={colors.blue} />
          </Row>
        </PressableScale>
        {showRules && (
          <View style={{ marginTop: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: colors.bg }}>
            {RULES.map((r) => (
              <Row key={r} gap={8} style={{ paddingVertical: 3 }}>
                <Ionicons name="close-circle" size={14} color={colors.danger} />
                <Text style={[type.caption, { color: colors.ink, flex: 1 }]}>{r}</Text>
              </Row>
            ))}
            <Text style={[type.caption, { marginTop: space.sm }]}>
              Photos are checked automatically before anyone else sees them. Anyone can report a profile, and reported photos are hidden straight away.
              {photoChecksOnline ? '' : ' The checker isn’t connected in this preview, so new photos stay visible only to you.'}
            </Text>
          </View>
        )}
      </Card>
    </>
  );
}
