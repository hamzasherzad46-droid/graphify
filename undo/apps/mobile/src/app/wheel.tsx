import { Redirect } from 'expo-router';

/** The wheel moved inside Discover; older links still work. */
export default function WheelRedirect() {
  return <Redirect href="/discover/wheel" />;
}
