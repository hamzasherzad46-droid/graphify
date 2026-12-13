import { supabase } from '@/lib/supabase';

export interface UniversityOption {
  id: string;
  name: string;
}

/** Which universities accept this email? Empty list = not a uni email we know. */
export async function universitiesForEmail(email: string): Promise<UniversityOption[]> {
  const { data, error } = await supabase.rpc('universities_for_email', { p_email: email });
  if (error) throw error;
  return (data ?? []) as UniversityOption[];
}

/** Sends the 6-digit code. Creates the account on first use. */
export async function sendCode(email: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true },
  });
  if (error) throw error;
}

export async function verifyCode(email: string, token: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

/** Turns Supabase errors into sentences a student can act on. */
export function friendlyAuthError(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  if (/rate limit|security purposes|too many/i.test(message)) {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  if (/expired|invalid/i.test(message)) {
    return 'That code is wrong or has expired. Check the latest email, or send a new code.';
  }
  if (/database error saving new user|university email/i.test(message)) {
    return 'Uni Circle needs a UK university email address.';
  }
  if (/network|fetch/i.test(message)) {
    return 'Can’t reach Uni Circle. Check your connection and try again.';
  }
  return 'Something went wrong. Please try again.';
}
