import type { ApiErrorBody } from '@undo/shared';
import { API_URL } from './config';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let currentToken: string | null = null;
let onUnauthorized: ((notice?: string) => void) | null = null;

export function setApiToken(token: string | null): void {
  currentToken = token;
}

/** Called when the server says the session is no longer valid, with a reason to show when it gave one. */
export function setUnauthorizedHandler(handler: ((notice?: string) => void) | null): void {
  onUnauthorized = handler;
}

type Body = Record<string, unknown> | FormData | undefined;

export async function api<T = unknown>(method: string, path: string, body?: Body): Promise<T> {
  const headers: Record<string, string> = {};
  if (currentToken) headers.authorization = `Bearer ${currentToken}`;
  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body: payload });
  } catch {
    throw new ApiError(0, 'network_error', 'Cannot reach UNDO. Check your connection and try again.');
  }

  if (res.status === 204 || res.status === 202) {
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }
  const text = await res.text();
  let data: unknown = undefined;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!res.ok) {
    const err = (data as ApiErrorBody | undefined)?.error;
    // Only a dead session (or a closed account) signs the app out; a wrong password on a
    // password-confirmed action is an ordinary error.
    const sessionEnded = (res.status === 401 && err?.code === 'unauthenticated') || err?.code === 'account_banned';
    // Closed because the ID showed they are under 18: sign out and say why on the welcome screen.
    if (err?.code === 'underage' && currentToken && onUnauthorized) onUnauthorized(err.message);
    else if (sessionEnded && currentToken && onUnauthorized) onUnauthorized();
    throw new ApiError(
      res.status,
      err?.code ?? 'http_error',
      err?.message ?? `Something went wrong (${res.status}).`,
      err?.fields ?? {},
    );
  }
  return data as T;
}

export const get = <T>(path: string) => api<T>('GET', path);
export const post = <T>(path: string, body?: Body) => api<T>('POST', path, body);
export const put = <T>(path: string, body?: Body) => api<T>('PUT', path, body);
export const patch = <T>(path: string, body?: Body) => api<T>('PATCH', path, body);
export const del = <T>(path: string, body?: Body) => api<T>('DELETE', path, body);

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something went wrong.';
}

export function fieldErrors(err: unknown): Record<string, string> {
  return err instanceof ApiError ? err.fields : {};
}
