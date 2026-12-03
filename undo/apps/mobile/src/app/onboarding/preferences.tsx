import { useMe, useSession } from '../../lib/session';
import { Screen } from '../../ui/components';
import { PreferencesForm } from '../../features/PreferencesForm';
import { goToNextStep, StepHeader } from '../../features/onboarding';

export default function PreferencesStep() {
  const me = useMe();
  const { setMe } = useSession();
  return (
    <Screen>
      <StepHeader step="preferences" title="Who would you like to meet?" subtitle="You can change this any time." />
      <PreferencesForm
        me={me}
        submitLabel="Start discovering"
        onMeChange={setMe}
        onSaved={(next) => {
          setMe(next);
          goToNextStep(next);
        }}
      />
    </Screen>
  );
}
