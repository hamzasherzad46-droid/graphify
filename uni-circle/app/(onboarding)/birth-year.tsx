import { useState } from 'react';
import { router } from 'expo-router';
import { AppText, Button, ErrorText, Screen, StepHeader, TextField } from '@/components/ui';
import { birthYearError } from '@/features/onboarding/validation';
import { useUpdateProfile } from '@/features/profile/api';

export default function BirthYear() {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const update = useUpdateProfile();

  async function onContinue() {
    const problem = birthYearError(value, new Date().getFullYear());
    if (problem) return setError(problem);
    try {
      await update.mutateAsync({ birth_year: Number(value) });
      router.replace('/university');
    } catch {
      setError('Couldn’t save. Check your connection and try again.');
    }
  }

  return (
    <Screen footer={<Button title="Continue" onPress={onContinue} loading={update.isPending} />}>
      <StepHeader step={1} total={4} title="What year were you born?" />
      <TextField
        label="Birth year"
        value={value}
        onChangeText={(t) => {
          setValue(t.replace(/\D/g, '').slice(0, 4));
          setError(null);
        }}
        placeholder="2005"
        keyboardType="number-pad"
        maxLength={4}
        autoFocus
      />
      <ErrorText>{error}</ErrorText>
      <AppText variant="caption" muted>
        We use this only to keep younger students safe: under-18s can only be messaged by friends
        and don’t appear in classmate suggestions. It’s never shown to anyone, and it can’t be changed later.
      </AppText>
    </Screen>
  );
}
