import { Redirect } from 'expo-router';
import { ONBOARDING_ROUTES, useSession } from '../lib/session';

/** Sends people to the right place for where they are in sign-up. */
export default function Index() {
  const { status, me } = useSession();
  if (status !== 'signed_in' || !me) return <Redirect href="/welcome" />;
  return <Redirect href={ONBOARDING_ROUTES[me.nextStep]} />;
}
