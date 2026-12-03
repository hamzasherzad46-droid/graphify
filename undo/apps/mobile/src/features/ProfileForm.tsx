import { useMemo, useState } from 'react';
import { View } from 'react-native';
import {
  COUNTRIES,
  GENDERS,
  GENDER_LABELS,
  INTENTS,
  INTENT_LABELS,
  INTEREST_CATEGORIES,
  INTERESTS,
  LANGUAGES,
  RELATIONSHIP_GOALS,
  RELATIONSHIP_GOAL_LABELS,
  type Gender,
  type Intent,
  type MeDto,
  type ProfileDto,
  type RelationshipGoal,
} from '@undo/shared';
import { errorMessage, fieldErrors, put } from '../lib/api';
import { Button, Chip, ChipRow, Field, Notice, Section, Text } from '../ui/components';
import { spacing, useColors } from '../ui/theme';

const COMMON_LANGUAGES = ['en', 'es', 'fr', 'de', 'it', 'pt', 'pl', 'ar', 'ur', 'hi', 'pa', 'bn', 'zh', 'ro', 'tr'];

export function ProfileForm({
  initial,
  submitLabel,
  onSaved,
}: {
  initial: ProfileDto | null;
  submitLabel: string;
  onSaved: (me: MeDto) => void;
}) {
  const c = useColors();
  const [displayName, setDisplayName] = useState(initial?.displayName ?? '');
  const [bio, setBio] = useState(initial?.bio ?? '');
  const [gender, setGender] = useState<Gender | null>(initial?.gender ?? null);
  const [intent, setIntent] = useState<Intent | null>(initial?.intent ?? null);
  const [goal, setGoal] = useState<RelationshipGoal | null>(initial?.relationshipGoal ?? null);
  const [languages, setLanguages] = useState<string[]>(initial?.languages ?? ['en']);
  const [interests, setInterests] = useState<string[]>(initial?.interests ?? []);
  const [countryCode, setCountryCode] = useState(initial?.countryCode ?? 'GB');
  const [city, setCity] = useState(initial?.city ?? '');
  const [languageQuery, setLanguageQuery] = useState('');
  const [countryQuery, setCountryQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  const languageName = useMemo(() => new Map(LANGUAGES.map((l) => [l.code, l.name])), []);
  const countryName = useMemo(() => new Map(COUNTRIES.map((x) => [x.code, x.name])), []);
  const languageMatches = useMemo(() => {
    const q = languageQuery.trim().toLowerCase();
    const list = q
      ? LANGUAGES.filter((l) => l.name.toLowerCase().includes(q)).map((l) => l.code)
      : COMMON_LANGUAGES.filter((code) => languageName.has(code));
    return list.filter((code) => !languages.includes(code)).slice(0, 12);
  }, [languageQuery, languages, languageName]);
  const countryMatches = useMemo(() => {
    const q = countryQuery.trim().toLowerCase();
    if (!q) return [];
    return COUNTRIES.filter((x) => x.name.toLowerCase().includes(q)).slice(0, 8);
  }, [countryQuery]);

  const toggle = (list: string[], value: string, set: (v: string[]) => void, max: number) => {
    if (list.includes(value)) set(list.filter((v) => v !== value));
    else if (list.length < max) set([...list, value]);
  };

  async function save() {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const me = await put<MeDto>('/v1/me/profile', {
        displayName,
        bio,
        gender,
        intent,
        relationshipGoal: intent === 'friendship' ? null : goal,
        languages,
        interests,
        countryCode,
        city,
      });
      onSaved(me);
    } catch (err) {
      setError(errorMessage(err));
      setFields(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  }

  const fieldError = (prefix: string) =>
    Object.entries(fields).find(([k]) => k === prefix || k.startsWith(`${prefix}.`))?.[1];

  return (
    <View>
      {error ? <Notice tone="danger">{Object.keys(fields).length ? 'Check the highlighted fields.' : error}</Notice> : null}
      <Field label="First name or nickname" value={displayName} onChangeText={setDisplayName} maxLength={40} error={fields.displayName} testID="display-name" />
      <Field
        label="About you"
        value={bio}
        onChangeText={setBio}
        multiline
        maxLength={500}
        style={{ minHeight: 110, textAlignVertical: 'top' }}
        hint={`${bio.length}/500 · no links or contact details`}
        error={fields.bio}
        testID="bio"
      />

      <Section title="I am">
        <ChipRow>
          {GENDERS.map((g) => (
            <Chip key={g} label={GENDER_LABELS[g]} selected={gender === g} onPress={() => setGender(g)} />
          ))}
        </ChipRow>
        {fields.gender ? <Text variant="caption" color={c.danger}>Choose one</Text> : null}
      </Section>

      <Section title="I’m here for">
        <ChipRow>
          {INTENTS.map((i) => (
            <Chip key={i} label={INTENT_LABELS[i]} selected={intent === i} onPress={() => setIntent(i)} />
          ))}
        </ChipRow>
        {fields.intent ? <Text variant="caption" color={c.danger}>Choose one</Text> : null}
      </Section>

      {intent && intent !== 'friendship' ? (
        <Section title={intent === 'dating' ? 'Looking for' : 'If it’s dating, I’m looking for (optional)'}>
          <ChipRow>
            {RELATIONSHIP_GOALS.map((g) => (
              <Chip key={g} label={RELATIONSHIP_GOAL_LABELS[g]} selected={goal === g} onPress={() => setGoal(goal === g ? null : g)} />
            ))}
          </ChipRow>
          {fields.relationshipGoal ? <Text variant="caption" color={c.danger}>{fields.relationshipGoal}</Text> : null}
        </Section>
      ) : null}

      <Section title={`Interests · ${interests.length}/10 (choose at least 3)`}>
        {INTEREST_CATEGORIES.map((cat) => (
          <View key={cat.id} style={{ marginBottom: spacing.md }}>
            <Text variant="caption" muted style={{ marginBottom: spacing.xxs }}>
              {cat.label}
            </Text>
            <ChipRow>
              {INTERESTS.filter((i) => i.category === cat.id).map((i) => (
                <Chip key={i.slug} label={i.label} selected={interests.includes(i.slug)} onPress={() => toggle(interests, i.slug, setInterests, 10)} />
              ))}
            </ChipRow>
          </View>
        ))}
        {fieldError('interests') ? <Text variant="caption" color={c.danger}>{fieldError('interests')}</Text> : null}
      </Section>

      <Section title="Languages I speak">
        <ChipRow>
          {languages.map((code) => (
            <Chip key={code} label={`${languageName.get(code) ?? code} ✕`} selected onPress={() => setLanguages(languages.filter((l) => l !== code))} />
          ))}
        </ChipRow>
        <View style={{ height: spacing.sm }} />
        <Field label="Add a language" value={languageQuery} onChangeText={setLanguageQuery} placeholder="Search" autoCorrect={false} />
        <ChipRow>
          {languageMatches.map((code) => (
            <Chip key={code} label={languageName.get(code) ?? code} onPress={() => toggle(languages, code, setLanguages, 8)} />
          ))}
        </ChipRow>
        {fieldError('languages') ? <Text variant="caption" color={c.danger}>{fieldError('languages')}</Text> : null}
      </Section>

      <Section title="Where I live">
        <Text style={{ marginBottom: spacing.xs }}>
          Country: <Text variant="title">{countryName.get(countryCode) ?? countryCode}</Text>
        </Text>
        <Field label="Change country" value={countryQuery} onChangeText={setCountryQuery} placeholder="Search countries" autoCorrect={false} />
        {countryMatches.length ? (
          <ChipRow>
            {countryMatches.map((x) => (
              <Chip
                key={x.code}
                label={x.name}
                selected={x.code === countryCode}
                onPress={() => {
                  setCountryCode(x.code);
                  setCountryQuery('');
                }}
              />
            ))}
          </ChipRow>
        ) : null}
        <View style={{ height: spacing.sm }} />
        <Field label="Town or city" value={city} onChangeText={setCity} maxLength={80} error={fields.city} testID="city" />
      </Section>

      <Button label={submitLabel} onPress={save} loading={busy} testID="save-profile" />
    </View>
  );
}
