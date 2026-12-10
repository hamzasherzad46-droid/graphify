import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  COUNTRIES,
  GENDERS,
  GENDER_LABELS,
  INTENT_TAG_DETAILS,
  INTENT_TAG_LABELS,
  INTENT_TAGS,
  INTEREST_CATEGORIES,
  INTERESTS,
  LANGUAGES,
  MAX_PROFILE_PROMPTS,
  OFFERED_PROMPTS,
  PROMPT_ANSWER_MAX,
  sortIntents,
  type Gender,
  type IntentTag,
  type MeDto,
  type ProfileDto,
} from '@undo/shared';
import { errorMessage, fieldErrors, put } from '../lib/api';
import { Button, Chip, ChipRow, Field, IconButton, Notice, Section, Text } from '../ui/components';
import { radii, spacing, useColors } from '../ui/theme';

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
  const [intents, setIntents] = useState<IntentTag[]>(initial?.intents ?? []);
  const [languages, setLanguages] = useState<string[]>(initial?.languages ?? ['en']);
  const [interests, setInterests] = useState<string[]>(initial?.interests ?? []);
  const [prompts, setPrompts] = useState<Array<{ promptId: string; question: string; answer: string }>>(
    initial?.prompts ?? [],
  );
  const [choosingPrompt, setChoosingPrompt] = useState(false);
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
        intents: sortIntents(intents),
        languages,
        interests,
        prompts: prompts.map(({ promptId, answer }) => ({ promptId, answer })),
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

      <Section title="I’m here for (choose any)">
        <ChipRow>
          {INTENT_TAGS.map((tag) => (
            <Chip
              key={tag}
              label={INTENT_TAG_LABELS[tag]}
              selected={intents.includes(tag)}
              onPress={() => setIntents(intents.includes(tag) ? intents.filter((x) => x !== tag) : [...intents, tag])}
              testID={`intent-${tag}`}
            />
          ))}
        </ChipRow>
        <Text variant="caption" muted style={{ marginTop: spacing.xxs }}>
          {intents.length
            ? sortIntents(intents).map((tag) => INTENT_TAG_DETAILS[tag]).join(' · ')
            : 'You’ll see people who picked at least one of the same.'}
        </Text>
        {fieldError('intents') ? <Text variant="caption" color={c.danger}>{fieldError('intents')}</Text> : null}
      </Section>

      <Section title={`Prompts · ${prompts.length}/${MAX_PROFILE_PROMPTS} (optional)`}>
        <Text variant="caption" muted style={{ marginBottom: spacing.sm }}>
          Answer up to {MAX_PROFILE_PROMPTS}. They show on your profile, in this order. No links or contact details.
        </Text>
        {prompts.map((p, i) => (
          <View
            key={p.promptId}
            style={{ borderWidth: 1, borderColor: c.border, borderRadius: radii.card, padding: spacing.sm, marginBottom: spacing.sm }}
          >
            <Field
              label={p.question}
              value={p.answer}
              onChangeText={(answer) => setPrompts(prompts.map((x, j) => (j === i ? { ...x, answer } : x)))}
              multiline
              maxLength={PROMPT_ANSWER_MAX}
              style={{ minHeight: 72, textAlignVertical: 'top' }}
              hint={`${p.answer.length}/${PROMPT_ANSWER_MAX}`}
              error={fieldError(`prompts.${i}`)}
              testID={`prompt-answer-${p.promptId}`}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.md }}>
              {i > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Move “${p.question}” up`}
                  onPress={() => setPrompts([...prompts.slice(0, i - 1), p, prompts[i - 1]!, ...prompts.slice(i + 1)])}
                  hitSlop={8}
                  testID={`prompt-up-${p.promptId}`}
                >
                  <Text variant="secondary" color={c.primary}>
                    Move up
                  </Text>
                </Pressable>
              ) : null}
              <IconButton
                icon="trash"
                label={`Remove “${p.question}”`}
                size={36}
                tone="plain"
                onPress={() => setPrompts(prompts.filter((_, j) => j !== i))}
                testID={`prompt-remove-${p.promptId}`}
              />
            </View>
          </View>
        ))}
        {prompts.length < MAX_PROFILE_PROMPTS ? (
          choosingPrompt ? (
            <View style={{ gap: spacing.xs }}>
              <Text variant="caption" muted>
                Choose a prompt
              </Text>
              <ChipRow>
                {OFFERED_PROMPTS.filter((q) => !prompts.some((p) => p.promptId === q.id)).map((q) => (
                  <Chip
                    key={q.id}
                    label={q.text}
                    onPress={() => {
                      setPrompts([...prompts, { promptId: q.id, question: q.text, answer: '' }]);
                      setChoosingPrompt(false);
                    }}
                    testID={`prompt-choose-${q.id}`}
                  />
                ))}
              </ChipRow>
              <Button label="Cancel" kind="ghost" onPress={() => setChoosingPrompt(false)} />
            </View>
          ) : (
            <Button label="Add a prompt" kind="secondary" icon="plus" onPress={() => setChoosingPrompt(true)} testID="add-prompt" />
          )
        ) : null}
        {fields.prompts ? <Text variant="caption" color={c.danger}>{fields.prompts}</Text> : null}
      </Section>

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
