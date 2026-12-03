import { useQueryClient } from '@tanstack/react-query';
import { useMe, useSession } from '../../lib/session';
import { Header, Screen } from '../../ui/components';
import { PreferencesForm } from '../../features/PreferencesForm';
import { goBack } from '../../features/navigation';

export default function EditPreferences() {
  const me = useMe();
  const { setMe } = useSession();
  const qc = useQueryClient();
  return (
    <Screen>
      <Header title="Discovery preferences" onBack={() => goBack()} />
      <PreferencesForm
        me={me}
        submitLabel="Save"
        onMeChange={(next) => {
          setMe(next);
          void qc.invalidateQueries({ queryKey: ['discovery'] });
        }}
        onSaved={(next) => {
          setMe(next);
          void qc.invalidateQueries({ queryKey: ['discovery'] });
          goBack();
        }}
      />
    </Screen>
  );
}
