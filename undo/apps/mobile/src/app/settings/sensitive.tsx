import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ETHNIC_GROUPS,
  ETHNIC_GROUP_EXAMPLES,
  ETHNIC_GROUP_LABELS,
  MAX_OWN_ETHNIC_GROUPS,
  MONK_SCALE_CREDIT,
  MONK_TONE_COLOURS,
  SENSITIVE_CONSENT_POINTS,
  SENSITIVE_CONSENT_STATEMENT,
  SKIN_TONES,
  type EthnicGroup,
  type SensitiveDto,
  type SkinTone,
} from '@undo/shared';
import { del, errorMessage, get, post, put } from '../../lib/api';
import { Button, Checkbox, Header, Loading, Notice, Screen, Section, Text } from '../../ui/components';
import { ConfirmSheet } from '../../ui/Sheet';
import { Icon } from '../../ui/icons';
import { goBack } from '../../features/navigation';
import { radii, spacing, useColors } from '../../ui/theme';

const KEY = ['sensitive'] as const;

function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

/** The ten Monk tones as tappable swatches. */
function TonePicker({
  selected,
  onToggle,
  label,
  testPrefix,
}: {
  selected: SkinTone[];
  onToggle: (t: SkinTone) => void;
  label: (t: SkinTone) => string;
  testPrefix: string;
}) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {SKIN_TONES.map((t) => {
        const on = selected.includes(t);
        return (
          <Pressable
            key={t}
            accessibilityRole="checkbox"
            aria-checked={on}
            accessibilityLabel={label(t)}
            onPress={() => onToggle(t)}
            hitSlop={4}
            testID={`${testPrefix}-${t}`}
            style={({ pressed }) => ({ alignItems: 'center', gap: 2, opacity: pressed ? 0.8 : 1 })}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: MONK_TONE_COLOURS[t],
                borderWidth: on ? 3 : 1,
                borderColor: on ? c.primary : c.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {on ? <Icon name="check" size={18} color={t <= 5 ? '#1A1A1A' : '#FFFFFF'} strokeWidth={3} /> : null}
            </View>
            <Text variant="caption" muted>
              {t}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function SensitiveSettings() {
  const c = useColors();
  const qc = useQueryClient();
  const data = useQuery({ queryKey: KEY, queryFn: () => get<SensitiveDto>('/v1/me/sensitive') });
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  const [ownGroups, setOwnGroups] = useState<EthnicGroup[]>([]);
  const [ownTone, setOwnTone] = useState<SkinTone | null>(null);
  const [wantGroups, setWantGroups] = useState<EthnicGroup[]>([]);
  const [wantTones, setWantTones] = useState<SkinTone[]>([]);

  const d = data.data;
  useEffect(() => {
    if (!d) return;
    setOwnGroups(d.attributes.ethnicGroups);
    setOwnTone(d.attributes.skinTone);
    setWantGroups(d.preferences.ethnicGroups);
    setWantTones(d.preferences.skinTones);
  }, [d]);

  function settle(next: SensitiveDto, message: string) {
    qc.setQueryData(KEY, next);
    void qc.invalidateQueries({ queryKey: ['discovery'] });
    setNotice({ tone: 'success', text: message });
  }

  async function giveConsent() {
    if (!d) return;
    setBusy(true);
    setNotice(null);
    try {
      const next = await post<SensitiveDto>('/v1/me/sensitive/consent', { version: d.consentVersion, agree: true });
      qc.setQueryData(KEY, next);
    } catch (err) {
      setNotice({ tone: 'danger', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setNotice(null);
    try {
      await put<SensitiveDto>('/v1/me/sensitive/attributes', { ethnicGroups: ownGroups, skinTone: ownTone });
      const next = await put<SensitiveDto>('/v1/me/sensitive/preferences', { ethnicGroups: wantGroups, skinTones: wantTones });
      settle(next, 'Saved. Discover now uses these filters.');
    } catch (err) {
      setNotice({ tone: 'danger', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function withdraw() {
    setBusy(true);
    setNotice(null);
    try {
      const next = await del<SensitiveDto>('/v1/me/sensitive');
      setAgreed(false);
      settle(next, 'Consent withdrawn. Everything you shared here has been deleted.');
    } catch (err) {
      setNotice({ tone: 'danger', text: errorMessage(err) });
    } finally {
      setBusy(false);
      setConfirmWithdraw(false);
    }
  }

  const hasData =
    !!d && (d.attributes.ethnicGroups.length > 0 || d.attributes.skinTone !== null || d.preferences.ethnicGroups.length > 0 || d.preferences.skinTones.length > 0);
  const withdrawButton = (
    <Button
      label="Withdraw consent and delete"
      kind="ghost"
      icon="trash"
      onPress={() => setConfirmWithdraw(true)}
      style={{ marginTop: spacing.md }}
      testID="withdraw-sensitive"
    />
  );

  const consented = !!d?.available && !!d.consent?.current;
  let body: React.ReactNode;
  if (!d) {
    body = data.error ? <Notice tone="danger">{errorMessage(data.error)}</Notice> : <Loading />;
  } else if (!d.available) {
    body = (
      <>
        <Notice>Sharing ethnicity and skin tone isn’t switched on in this version of UNDO.</Notice>
        <Text muted style={{ marginBottom: spacing.md }}>
          It stays off until the consent wording has been reviewed by a lawyer and our data protection assessment has been updated.
        </Text>
        {d.consent || hasData ? (
          <>
            <Text style={{ marginBottom: spacing.sm }}>
              You shared some of these details earlier. They aren’t used while this is switched off, and you can delete them now.
            </Text>
            {withdrawButton}
          </>
        ) : null}
      </>
    );
  } else if (!d.consent || !d.consent.current) {
    body = (
      <>
        {d.consent && !d.consent.current ? (
          <Notice tone="warning">We’ve changed how this works. Read it again and agree to keep making changes.</Notice>
        ) : null}
        <Text style={{ marginBottom: spacing.lg }}>
          Optional. Some people want to say who they’d like to meet, and you can too. Nothing in UNDO needs it.
        </Text>
        {SENSITIVE_CONSENT_POINTS.map((p) => (
          <View key={p.title} style={{ marginBottom: spacing.md, gap: 2 }}>
            <Text variant="title">{p.title}</Text>
            <Text muted>{p.body}</Text>
          </View>
        ))}
        <View style={{ backgroundColor: c.surface, borderRadius: radii.card, padding: spacing.md, marginVertical: spacing.md }}>
          <Checkbox label={SENSITIVE_CONSENT_STATEMENT} checked={agreed} onChange={setAgreed} testID="sensitive-consent" />
        </View>
        <Button label="Agree and continue" onPress={giveConsent} loading={busy} disabled={!agreed} testID="sensitive-agree" />
        <Button label="Not now" kind="ghost" onPress={() => goBack('/settings/preferences')} style={{ marginTop: spacing.sm }} />
        {d.consent ? withdrawButton : null}
      </>
    );
  } else {
    body = (
      <>
        <Text muted style={{ marginBottom: spacing.lg }}>
          Nobody sees what you choose here, and it’s never used to rank anyone. People who haven’t shared anything are always shown.
        </Text>

        <Section title="About you">
          <Text variant="secondary" muted style={{ marginBottom: spacing.sm }}>
            Lets other people’s filters include you. Choose up to {MAX_OWN_ETHNIC_GROUPS}, or none.
          </Text>
          {ETHNIC_GROUPS.map((g) => (
            <Checkbox
              key={g}
              label={ETHNIC_GROUP_LABELS[g]}
              detail={ETHNIC_GROUP_EXAMPLES[g]}
              checked={ownGroups.includes(g)}
              disabled={!ownGroups.includes(g) && ownGroups.length >= MAX_OWN_ETHNIC_GROUPS}
              onChange={() => setOwnGroups(toggle(ownGroups, g))}
              testID={`own-group-${g}`}
            />
          ))}
          <Text variant="title" style={{ marginTop: spacing.md, marginBottom: spacing.sm }}>
            Skin tone
          </Text>
          <TonePicker
            selected={ownTone === null ? [] : [ownTone]}
            onToggle={(t) => setOwnTone(ownTone === t ? null : t)}
            label={(t) => `My skin tone is ${t} of 10`}
            testPrefix="own-tone"
          />
          <Text variant="caption" muted style={{ marginTop: spacing.xs }}>
            {ownTone === null ? 'Not shared. Tap a tone to share it.' : `Tone ${ownTone} of 10. Tap it again to stop sharing.`}
          </Text>
        </Section>

        <Section title="Who you’d like to see">
          <Text variant="secondary" muted style={{ marginBottom: spacing.sm }}>
            Leave everything unticked for no preference. This works both ways: people who shared a group you leave out won’t see you
            either.
          </Text>
          {ETHNIC_GROUPS.map((g) => (
            <Checkbox
              key={g}
              label={ETHNIC_GROUP_LABELS[g]}
              checked={wantGroups.includes(g)}
              onChange={() => setWantGroups(toggle(wantGroups, g))}
              testID={`want-group-${g}`}
            />
          ))}
          <Text variant="title" style={{ marginTop: spacing.md, marginBottom: spacing.sm }}>
            Skin tones
          </Text>
          <TonePicker
            selected={wantTones}
            onToggle={(t) => setWantTones(toggle(wantTones, t))}
            label={(t) => `Show people with skin tone ${t} of 10`}
            testPrefix="want-tone"
          />
        </Section>

        {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
        <Button label="Save" onPress={save} loading={busy} testID="save-sensitive" />
        {withdrawButton}
        <Text variant="caption" muted style={{ marginTop: spacing.lg }}>
          Ethnic groups are the five used by the 2021 Census for England and Wales. {MONK_SCALE_CREDIT}
        </Text>
      </>
    );
  }

  return (
    <Screen>
      <Header title="Ethnicity and skin tone" onBack={() => goBack('/settings/preferences')} />
      {/* In the full form the message sits next to the Save button instead. */}
      {notice && !consented ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
      {body}
      <ConfirmSheet
        visible={confirmWithdraw}
        title="Withdraw and delete?"
        message="Your ethnicity, skin tone and preferences are deleted now and stop being used straight away. You can share again later."
        confirmLabel="Withdraw and delete"
        danger
        busy={busy}
        onConfirm={withdraw}
        onCancel={() => setConfirmWithdraw(false)}
      />
    </Screen>
  );
}
