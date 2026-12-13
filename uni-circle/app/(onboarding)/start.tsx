import { Redirect } from 'expo-router';
import { AppText, Button, Loading, Screen } from '@/components/ui';
import { nextOnboardingStep, useProfile } from '@/features/profile/api';
import { signOut } from '@/features/auth/api';

/** Sends the student to the first question they haven't answered (handy if they quit halfway). */
export default function OnboardingStart() {
  const profile = useProfile();

  if (profile.isPending) return <Loading />;
  if (profile.isError) {
    return (
      <Screen>
        <AppText variant="heading">Couldn’t load your account</AppText>
        <AppText muted>Check your connection and try again.</AppText>
        <Button title="Try again" onPress={() => profile.refetch()} />
        <Button title="Sign out" variant="secondary" onPress={() => signOut().catch(() => {})} />
      </Screen>
    );
  }

  const step = nextOnboardingStep(profile.data);
  if (step === 'done') return <Loading />; // the root layout is about to switch to the tabs
  return <Redirect href={`/${step}`} />;
}
