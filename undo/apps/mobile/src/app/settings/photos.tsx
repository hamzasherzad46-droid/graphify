import { useMe, useSession } from '../../lib/session';
import { Header, Screen, Text } from '../../ui/components';
import { PhotoManager } from '../../features/PhotoManager';
import { goBack } from '../../features/navigation';
import { spacing } from '../../ui/theme';

export default function EditPhotos() {
  const me = useMe();
  const { setMe } = useSession();
  return (
    <Screen>
      <Header title="Photos" onBack={() => goBack()} />
      <Text muted style={{ marginBottom: spacing.lg }}>
        Your first approved photo is your main photo. New photos are checked before anyone else can see them. You always
        need at least one photo that is approved or waiting for review.
      </Text>
      <PhotoManager me={me} onChange={setMe} />
    </Screen>
  );
}
