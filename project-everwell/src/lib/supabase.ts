import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from '../config';

let client: SupabaseClient | null = null;

export const hasServer = (): boolean => SUPABASE_URL !== '' && SUPABASE_KEY !== '';

export const supabase = (): SupabaseClient => {
  client ??= createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
  });
  return client;
};

/**
 * Everyone gets an anonymous account the first time the server is needed, so the daily limit
 * has something to count. No name or email is asked for until backup is turned on.
 */
export const sessionToken = async (): Promise<string> => {
  const { auth } = supabase();
  const existing = (await auth.getSession()).data.session;
  if (existing) return existing.access_token;
  const { data, error } = await auth.signInAnonymously();
  if (error || !data.session) throw error ?? new Error('No session');
  return data.session.access_token;
};
