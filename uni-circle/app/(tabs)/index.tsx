import { AppText, Card, Screen } from '@/components/ui';
import { MoneyCard } from '@/features/money/MoneyCard';
import { useProfile } from '@/features/profile/api';

export default function Home() {
  const name = useProfile().data?.profile.display_name;
  return (
    <Screen scroll>
      <AppText variant="title">Hi{name ? `, ${name.split(' ')[0]}` : ''}</AppText>
      <Card>
        <AppText variant="label">Next lecture</AppText>
        <AppText muted>Your timetable arrives in the next stage.</AppText>
      </Card>
      <MoneyCard />
    </Screen>
  );
}
