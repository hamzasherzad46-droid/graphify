import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createClient } from '@supabase/supabase-js';
import { createChunkedStore } from './chunkedSecureStore';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  throw new Error(
    'Missing Supabase settings. Copy .env.example to .env and fill in ' +
      'EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, then restart Expo.',
  );
}

export const supabase = createClient(url, key, {
  auth: {
    storage: createChunkedStore(SecureStore),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false, // we sign in with a code, never a link
  },
});

// Only refresh the login token while the app is on screen (Supabase's advice for mobile).
AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});
