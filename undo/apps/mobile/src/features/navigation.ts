import { router, type Href } from 'expo-router';

/** Goes back, or to `fallback` when the screen was opened directly (for example from a web link). */
export function goBack(fallback: Href = '/you'): void {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
