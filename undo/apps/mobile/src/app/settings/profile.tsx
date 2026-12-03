import { useMe, useSession } from '../../lib/session';
import { Header, Screen } from '../../ui/components';
import { ProfileForm } from '../../features/ProfileForm';
import { goBack } from '../../features/navigation';

export default function EditProfile() {
  const me = useMe();
  const { setMe } = useSession();
  return (
    <Screen>
      <Header title="Edit profile" onBack={() => goBack()} />
      <ProfileForm
        initial={me.profile}
        submitLabel="Save"
        onSaved={(next) => {
          setMe(next);
          goBack();
        }}
      />
    </Screen>
  );
}
