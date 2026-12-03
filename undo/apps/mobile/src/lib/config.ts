import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Where the API lives. Set EXPO_PUBLIC_API_URL for anything other than local development.
 * In development on a phone, the API is assumed to run on the same machine as the Expo dev server.
 */
function resolveApiUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured.replace(/\/+$/, '');
  if (Platform.OS === 'web') return 'http://localhost:4000';
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host) return `http://${host}:4000`;
  return Platform.OS === 'android' ? 'http://10.0.2.2:4000' : 'http://localhost:4000';
}

export const API_URL = resolveApiUrl();

/**
 * Media links are signed over the file key and expiry only, so they can be pointed at the host
 * this app reaches the API on (useful when the server's public URL is localhost in development).
 */
export function mediaUrl(url: string): string {
  const i = url.indexOf('/v1/media/');
  return i >= 0 ? `${API_URL}${url.slice(i)}` : url;
}
