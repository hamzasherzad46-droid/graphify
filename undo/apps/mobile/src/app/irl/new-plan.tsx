import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  GROUP_PLAN_AUDIENCES,
  GROUP_PLAN_AUDIENCE_LABELS,
  GROUP_PLAN_MAX_DAYS_AHEAD,
  GROUP_PLAN_VIBES,
  GROUP_PLAN_VIBE_LABELS,
  type GroupPlanAudience,
  type GroupPlanDto,
  type GroupPlanVibe,
  type PlaceInput,
} from '@undo/shared';
import { errorMessage, fieldErrors, post } from '../../lib/api';
import { keys } from '../../lib/cache';
import { useMe } from '../../lib/session';
import { Button, Chip, ChipRow, Field, Header, IconButton, Notice, Screen, Section, Segmented, Text } from '../../ui/components';
import { goBack } from '../../features/navigation';
import { AreaPicker } from '../../features/meet/AreaPicker';
import { WhenPicker, whenOf } from '../../features/meet/WhenPicker';
import { spacing } from '../../ui/theme';

const DAYS = GROUP_PLAN_MAX_DAYS_AHEAD;

export default function NewGroupPlan() {
  const qc = useQueryClient();
  const me = useMe();
  const [title, setTitle] = useState('');
  const [day, setDay] = useState<number | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const [area, setArea] = useState<PlaceInput | null>(null);
  const [address, setAddress] = useState('');
  const [cap, setCap] = useState(6);
  const [vibe, setVibe] = useState<GroupPlanVibe | null>(null);
  const [audience, setAudience] = useState<GroupPlanAudience>('both');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const nearMe = !!me.profile?.hasLocation;

  async function submit() {
    const startsAt = whenOf(DAYS, day, slot);
    const missing: Record<string, string> = {};
    if (!startsAt) missing.startsAt = 'Choose a day and time';
    if (!vibe) missing.vibe = 'Choose a vibe';
    if (!area && !nearMe) missing.area = 'Choose an area';
    if (Object.keys(missing).length) {
      setFields(missing);
      return;
    }
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const plan = await post<GroupPlanDto>('/v1/irl/plans', {
        title: title.trim(),
        startsAt: startsAt!.toISOString(),
        area,
        address: address.trim(),
        cap,
        vibe,
        audience,
      });
      void qc.invalidateQueries({ queryKey: keys.groupPlans });
      qc.setQueryData(keys.groupPlan(plan.id), plan);
      router.replace({ pathname: '/irl/plan/[id]', params: { id: plan.id } });
    } catch (err) {
      setError(errorMessage(err));
      setFields(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <Button
          label="Post the plan"
          onPress={() => void submit()}
          loading={busy}
          disabled={title.trim().length < 3 || address.trim().length < 3}
          testID="post-plan"
        />
      }
    >
      <Header title="Host a plan" onBack={() => goBack('/irl')} />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field label="Title" value={title} onChangeText={setTitle} placeholder="Rooftop drinks, house party, park picnic…" maxLength={80} error={fields.title} testID="plan-title" />
      <Section title="When">
        <WhenPicker days={DAYS} day={day} slot={slot} onDay={setDay} onSlot={setSlot} minLeadMs={30 * 60_000} error={fields.startsAt} testID="plan-when" />
      </Section>
      <Section title="Area (shown to everyone)">
        <AreaPicker value={area} onChange={setArea} error={fields.area} />
        {area === null && nearMe ? (
          <Text variant="secondary" muted style={{ marginTop: spacing.xs }}>
            Shown as your town, {me.profile?.city}. Your exact location is never shown.
          </Text>
        ) : null}
      </Section>
      <Section title="Exact address (only for people you approve)">
        <Field
          label="Address"
          value={address}
          onChangeText={setAddress}
          placeholder="Venue name, street and number"
          maxLength={200}
          error={fields.address}
          hint="Only you and the people you approve see this. Links can’t be added."
          testID="plan-address"
        />
      </Section>
      <Section title="How many people, including you">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <IconButton icon="minus" label="One fewer" onPress={() => setCap((n) => Math.max(2, n - 1))} disabled={cap <= 2} />
          <Text variant="displayS" style={{ minWidth: 40, textAlign: 'center' }} testID="plan-cap">
            {cap}
          </Text>
          <IconButton icon="plus" label="One more" onPress={() => setCap((n) => Math.min(30, n + 1))} disabled={cap >= 30} />
        </View>
      </Section>
      <Section title="Vibe">
        <ChipRow>
          {GROUP_PLAN_VIBES.map((v) => (
            <Chip key={v} label={GROUP_PLAN_VIBE_LABELS[v]} selected={vibe === v} onPress={() => setVibe(v)} testID={`plan-vibe-${v}`} />
          ))}
        </ChipRow>
        {fields.vibe ? <Text variant="caption" muted>{fields.vibe}</Text> : null}
      </Section>
      <Section title="Who it’s for">
        <Segmented
          label="Who it’s for"
          options={GROUP_PLAN_AUDIENCES.map((a) => ({ value: a, label: GROUP_PLAN_AUDIENCE_LABELS[a] }))}
          value={audience}
          onChange={setAudience}
          testID="plan-audience"
        />
        <Text variant="secondary" muted style={{ marginTop: spacing.xs }}>
          {audience === 'friends'
            ? 'Shown to people here to make friends.'
            : audience === 'dating'
              ? 'Shown to people here for dating (Relationship or Casual).'
              : 'Shown to everyone nearby.'}
        </Text>
      </Section>
    </Screen>
  );
}
