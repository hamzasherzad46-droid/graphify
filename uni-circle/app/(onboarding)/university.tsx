import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { AppText, Button, ChoiceRow, ErrorText, Loading, Screen, StepHeader } from '@/components/ui';
import { universitiesForEmail } from '@/features/auth/api';
import { useAuth } from '@/features/auth/AuthProvider';
import { useProfile, useUpdateProfile } from '@/features/profile/api';

export default function University() {
  const { session } = useAuth();
  const email = session?.user.email ?? '';
  const profile = useProfile();
  const update = useUpdateProfile();
  const unis = useQuery({ queryKey: ['unis-for-email', email], queryFn: () => universitiesForEmail(email) });
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Pre-select: whatever sign-up picked, or the only match.
  useEffect(() => {
    if (selected) return;
    const preset = profile.data?.profile.uni_id ?? (unis.data?.length === 1 ? unis.data[0]?.id : undefined);
    if (preset) setSelected(preset);
  }, [profile.data, unis.data, selected]);

  if (unis.isPending) return <Loading />;

  async function onContinue() {
    if (!selected) return setError('Choose your university.');
    try {
      await update.mutateAsync({ uni_id: selected });
      router.replace('/course');
    } catch {
      setError('Couldn’t save. Check your connection and try again.');
    }
  }

  return (
    <Screen scroll footer={<Button title="Continue" onPress={onContinue} loading={update.isPending} disabled={!selected} />}>
      <StepHeader step={2} total={4} title="Your university" subtitle={`Based on ${email}`} />
      {unis.isError ? <ErrorText>Couldn’t load universities. Pull back and try again.</ErrorText> : null}
      {(unis.data ?? []).map((u) => (
        <ChoiceRow key={u.id} title={u.name} selected={selected === u.id} onPress={() => setSelected(u.id)} />
      ))}
      <ErrorText>{error}</ErrorText>
      <AppText variant="caption" muted>Only universities that match your email address are shown.</AppText>
    </Screen>
  );
}
