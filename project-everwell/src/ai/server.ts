import type { AiFailure, AiRequest } from '../../supabase/functions/_shared/contract';
import { SUPABASE_KEY, SUPABASE_URL } from '../config';
import { sessionToken } from '../lib/supabase';
import { AiError } from './failures';

const FAILURES: readonly AiFailure[] = ['limit', 'month', 'busy', 'off', 'failed'];

/** The key for the AI never leaves the server. The app only sends its own sign-in token. */
export const askServer = async (request: AiRequest): Promise<unknown> => {
  if (!SUPABASE_URL) throw new AiError('off');
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 60_000);
  let response: Response;
  try {
    const token = await sessionToken();
    response = await fetch(`${SUPABASE_URL}/functions/v1/ai`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(request),
      signal: stop.signal,
    });
  } catch {
    throw new AiError('offline');
  } finally {
    clearTimeout(timer);
  }
  const body = (await response.json().catch(() => null)) as { result?: unknown; error?: string } | null;
  if (response.ok && body?.result) return body.result;
  throw new AiError(FAILURES.find((why) => why === body?.error) ?? 'failed');
};
