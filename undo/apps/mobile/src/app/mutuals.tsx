import { Redirect } from 'expo-router';

/** Mutuals moved inside Discover; older links still work. */
export default function MutualsRedirect() {
  return <Redirect href="/discover/mutuals" />;
}
