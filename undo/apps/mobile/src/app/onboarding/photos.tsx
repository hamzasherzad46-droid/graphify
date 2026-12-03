import { useMe, useSession } from '../../lib/session';
import { Button, Screen } from '../../ui/components';
import { PhotoManager } from '../../features/PhotoManager';
import { goToNextStep, StepHeader } from '../../features/onboarding';
import { spacing } from '../../ui/theme';

export default function PhotosStep() {
  const me = useMe();
  const { setMe } = useSession();
  const ready = me.photos.some((p) => p.status !== 'rejected');
  return (
    <Screen>
      <StepHeader step="photos" title="Add your photos" subtitle="Add at least one clear photo of yourself. You can add up to six." />
      <PhotoManager me={me} onChange={setMe} />
      <Button label="Continue" onPress={() => goToNextStep(me)} disabled={!ready} style={{ marginTop: spacing.xl }} testID="photos-continue" />
    </Screen>
  );
}
