import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { AppText, Button, ChoiceRow, ErrorText, Screen, StepHeader, TextField } from '@/components/ui';
import { YEARS_OF_STUDY, yearLabel } from '@/features/onboarding/validation';
import { useProfile, useUpdateProfile } from '@/features/profile/api';
import { spacing } from '@/theme/tokens';

export default function Course() {
  const existing = useProfile().data?.profile;
  const update = useUpdateProfile();
  const [name, setName] = useState(existing?.display_name ?? '');
  const [course, setCourse] = useState(existing?.course ?? '');
  const [year, setYear] = useState<number | null>(existing?.year ?? null);
  const [error, setError] = useState<string | null>(null);

  async function onContinue() {
    if (!name.trim()) return setError('Add the name your friends know you by.');
    if (!course.trim()) return setError('Add your course, e.g. BSc Biology.');
    if (year === null) return setError('Choose your year of study.');
    try {
      await update.mutateAsync({ display_name: name.trim(), course: course.trim(), year });
      router.replace('/modules');
    } catch {
      setError('Couldn’t save. Check your connection and try again.');
    }
  }

  return (
    <Screen scroll footer={<Button title="Continue" onPress={onContinue} loading={update.isPending} />}>
      <StepHeader step={3} total={4} title="About you" />
      <TextField label="Your name" value={name} onChangeText={setName} placeholder="Sam Patel" autoComplete="name" maxLength={60} />
      <TextField label="Course" value={course} onChangeText={setCourse} placeholder="BSc Biology" maxLength={120} />
      <View style={{ gap: spacing.sm }}>
        <AppText variant="label">Year of study</AppText>
        {YEARS_OF_STUDY.map((y) => (
          <ChoiceRow key={y} title={yearLabel(y)} selected={year === y} onPress={() => setYear(y)} />
        ))}
      </View>
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}
