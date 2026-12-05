import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useMe, useSession } from '../../lib/session';
import { Header, ListRow, Screen, Section } from '../../ui/components';
import { PreferencesForm } from '../../features/PreferencesForm';
import { goBack } from '../../features/navigation';

export default function EditPreferences() {
  const me = useMe();
  const { setMe, capabilities } = useSession();
  const qc = useQueryClient();
  return (
    <Screen>
      <Header title="Discovery preferences" onBack={() => goBack()} />
      <PreferencesForm
        me={me}
        submitLabel="Save"
        moreFilters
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
      <Section title="Also">
        {capabilities?.features.sensitiveFilters ? (
          <ListRow
            icon="people"
            label="Ethnicity and skin tone"
            detail="Optional. Needs your explicit consent."
            onPress={() => router.push('/settings/sensitive')}
          />
        ) : null}
        <ListRow
          icon="info"
          label="How discovery works"
          detail="Who you see, in what order, and why"
          onPress={() => router.push('/settings/how-discovery-works')}
        />
      </Section>
    </Screen>
  );
}
