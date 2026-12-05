import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import * as Location from 'expo-location';
import {
  GENDERS,
  GENDER_PLURAL_LABELS,
  MAXIMUM_AGE,
  MINIMUM_AGE,
  RELATIONSHIP_GOALS,
  RELATIONSHIP_GOAL_LABELS,
  type Gender,
  type MeDto,
  type RelationshipGoal,
} from '@undo/shared';
import { del, errorMessage, fieldErrors, put } from '../lib/api';
import { Button, Chip, ChipRow, Notice, Section, Text, ToggleRow } from '../ui/components';
import { radii, spacing, useColors } from '../ui/theme';

const DISTANCES = [5, 10, 25, 50, 100, 300];

export function PreferencesForm({
  me,
  submitLabel,
  onSaved,
  onMeChange,
  moreFilters = false,
}: {
  me: MeDto;
  submitLabel: string;
  /** Show the optional filters (shared language, relationship goals). Onboarding leaves them out. */
  moreFilters?: boolean;
  onSaved: (me: MeDto) => void;
  /** Called when the location changes, without leaving the screen. */
  onMeChange: (me: MeDto) => void;
}) {
  const c = useColors();
  const p = me.preferences;
  const [seek, setSeek] = useState<Gender[]>(p?.seekGenders ?? []);
  const [ageMin, setAgeMin] = useState(p?.ageMin ?? Math.max(MINIMUM_AGE, me.user.age - 5));
  const [ageMax, setAgeMax] = useState(p?.ageMax ?? Math.min(MAXIMUM_AGE, me.user.age + 8));
  const [distance, setDistance] = useState(p?.maxDistanceKm ?? 25);
  const [sharedLanguageOnly, setSharedLanguageOnly] = useState(p?.sharedLanguageOnly ?? false);
  const [goals, setGoals] = useState<RelationshipGoal[]>(p?.relationshipGoals ?? []);
  const [busy, setBusy] = useState(false);
  const [locBusy, setLocBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locMessage, setLocMessage] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function shareLocation() {
    setLocBusy(true);
    setLocMessage(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setLocMessage('Location permission was not given. We’ll match you with people in the same town instead.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const next = await put<MeDto>('/v1/me/location', { lat: pos.coords.latitude, lng: pos.coords.longitude });
      onMeChange(next);
      setLocMessage('Location saved, rounded to about 1 km.');
    } catch (err) {
      setLocMessage(errorMessage(err));
    } finally {
      setLocBusy(false);
    }
  }

  async function forgetLocation() {
    setLocBusy(true);
    try {
      const next = await del<MeDto>('/v1/me/location');
      onMeChange(next);
      setLocMessage('Location removed. You’ll be matched by town only.');
    } catch (err) {
      setLocMessage(errorMessage(err));
    } finally {
      setLocBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const next = await put<MeDto>('/v1/me/preferences', {
        seekGenders: seek,
        ageMin,
        ageMax,
        maxDistanceKm: distance,
        ...(moreFilters ? { sharedLanguageOnly, relationshipGoals: goals } : {}),
      });
      onSaved(next);
    } catch (err) {
      setError(errorMessage(err));
      setFields(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  }

  const hasLocation = me.profile?.hasLocation ?? false;
  const dating = me.profile?.intent !== 'friendship';

  return (
    <View>
      {error ? <Notice tone="danger">{Object.keys(fields).length ? 'Check the highlighted fields.' : error}</Notice> : null}
      <Section title="Show me">
        <ChipRow>
          {GENDERS.map((g) => (
            <Chip
              key={g}
              label={GENDER_PLURAL_LABELS[g]}
              selected={seek.includes(g)}
              onPress={() => setSeek(seek.includes(g) ? seek.filter((x) => x !== g) : [...seek, g])}
            />
          ))}
        </ChipRow>
        {fields.seekGenders ? <Text variant="caption" color={c.danger}>{fields.seekGenders}</Text> : null}
      </Section>

      <Section title="Aged between">
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <Stepper label="Youngest" value={ageMin} min={MINIMUM_AGE} max={ageMax} onChange={setAgeMin} />
          <Stepper label="Oldest" value={ageMax} min={ageMin} max={MAXIMUM_AGE} onChange={setAgeMax} />
        </View>
        <Text variant="caption" muted style={{ marginTop: spacing.xs }}>
          People only see you if you also fit their age range.
        </Text>
      </Section>

      <Section title="Within">
        <ChipRow>
          {DISTANCES.map((d) => (
            <Chip key={d} label={`${d} km`} selected={distance === d} onPress={() => setDistance(d)} />
          ))}
        </ChipRow>
      </Section>

      <Section title="Your location (optional)">
        <Text variant="secondary" muted style={{ marginBottom: spacing.sm }}>
          {hasLocation
            ? 'Your location is saved, rounded to about 1 km. Others only ever see a rounded distance.'
            : Platform.OS === 'web'
              ? 'Without a location we show people in the same town. Your browser will ask for permission.'
              : 'Without a location we show people in the same town.'}
        </Text>
        {locMessage ? <Notice>{locMessage}</Notice> : null}
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button label={hasLocation ? 'Update location' : 'Use my location'} kind="secondary" icon="pin" onPress={shareLocation} loading={locBusy} style={{ flex: 1 }} />
          {hasLocation ? <Button label="Forget it" kind="ghost" onPress={forgetLocation} /> : null}
        </View>
      </Section>

      {moreFilters ? (
        <Section title="More filters">
          <ToggleRow
            label="Only people who share a language"
            description={`Uses the languages on your profile. It works both ways: people who don’t share one won’t see you either.`}
            value={sharedLanguageOnly}
            onChange={setSharedLanguageOnly}
          />
          {dating ? (
            <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
              <Text variant="title">Looking for</Text>
              <ChipRow>
                {RELATIONSHIP_GOALS.map((g) => (
                  <Chip
                    key={g}
                    label={RELATIONSHIP_GOAL_LABELS[g]}
                    selected={goals.includes(g)}
                    onPress={() => setGoals(goals.includes(g) ? goals.filter((x) => x !== g) : [...goals, g])}
                    testID={`goal-${g}`}
                  />
                ))}
              </ChipRow>
              <Text variant="caption" muted>
                {goals.length === 0
                  ? 'Anyone, whatever they’re looking for. Choose one or more to narrow it down.'
                  : 'Only people looking for one of these. People who haven’t said, such as those here for friendship, are still shown.'}
              </Text>
            </View>
          ) : null}
        </Section>
      ) : null}

      <Button label={submitLabel} onPress={save} loading={busy} testID="save-preferences" />
    </View>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const c = useColors();
  const btn = (text: string, next: number, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${text === '−' ? 'Decrease' : 'Increase'} ${label.toLowerCase()} age`}
      disabled={disabled}
      onPress={() => onChange(next)}
      style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: c.background, opacity: disabled ? 0.3 : 1 }}
    >
      <Text variant="title">{text}</Text>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.surface, borderRadius: radii.card, borderWidth: 1, borderColor: c.border, padding: spacing.sm }}>
      <Text variant="caption" muted>
        {label}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }} accessibilityLabel={`${label}: ${value}`}>
        {btn('−', value - 1, value <= min)}
        <Text variant="displayS">{value}</Text>
        {btn('+', value + 1, value >= max)}
      </View>
    </View>
  );
}
