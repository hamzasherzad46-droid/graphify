import { useMe, useSession } from '../../lib/session';
import { Screen } from '../../ui/components';
import { ProfileForm } from '../../features/ProfileForm';
import { goToNextStep, StepHeader } from '../../features/onboarding';

export default function ProfileStep() {
  const me = useMe();
  const { setMe } = useSession();
  return (
    <Screen>
      <StepHeader step="profile" title="About you" subtitle="This is what people see. Keep it honest and personal." />
      <ProfileForm
        initial={me.profile}
        submitLabel="Continue"
        onSaved={(next) => {
          setMe(next);
          goToNextStep(next);
        }}
      />
    </Screen>
  );
}
