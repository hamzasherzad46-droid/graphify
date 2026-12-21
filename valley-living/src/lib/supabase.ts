import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let client: SupabaseClient | null | undefined;

/** Returns a Supabase client when configured, otherwise null (demo mode). */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  client = url && key ? createClient(url, key, { auth: { persistSession: true } }) : null;
  return client;
}

export const isLive = Boolean(url && key);
