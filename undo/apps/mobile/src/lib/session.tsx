import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { CapabilitiesDto, MeDto, SessionDto } from '@undo/shared';
import { ApiError, get, post, setApiToken, setUnauthorizedHandler } from './api';
import { tokenStore } from './token-store';
import { forgetPushOnThisDevice } from './push';

interface SessionState {
  status: 'loading' | 'signed_out' | 'signed_in';
  token: string | null;
  me: MeDto | null;
  capabilities: CapabilitiesDto | null;
  /** Set when the API could not be reached at start-up. */
  startupError: string | null;
  /** Why the app signed out by itself, when the server said (shown on the welcome screen). */
  signedOutNotice?: string | null;
}

interface SessionApi extends SessionState {
  signIn(session: SessionDto): Promise<void>;
  signOut(options?: { everywhere?: boolean; skipServer?: boolean }): Promise<void>;
  setMe(me: MeDto): void;
  refreshMe(): Promise<MeDto | null>;
  retryStartup(): void;
}

const SessionContext = createContext<SessionApi | null>(null);

/** The server said this sign-in is over: the session expired or was revoked, or the account was closed. */
export function endsSession(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  return (err.status === 401 && err.code === 'unauthenticated') || err.code === 'account_banned' || err.code === 'underage';
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<SessionState>({
    status: 'loading',
    token: null,
    me: null,
    capabilities: null,
    startupError: null,
  });
  const [attempt, setAttempt] = useState(0);

  const clearLocal = useCallback(
    async (notice: string | null = null) => {
      // Signed out (here or by the server): this browser stops getting this account's notifications.
      await forgetPushOnThisDevice({ server: false }).catch(() => undefined);
      setApiToken(null);
      await tokenStore.clear();
      queryClient.clear();
      setState((s) => ({ ...s, status: 'signed_out', token: null, me: null, signedOutNotice: notice }));
    },
    [queryClient],
  );

  useEffect(() => {
    setUnauthorizedHandler((notice) => {
      void clearLocal(notice ?? null);
    });
    return () => setUnauthorizedHandler(null);
  }, [clearLocal]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const capabilities = await get<CapabilitiesDto>('/v1/capabilities');
        const token = await tokenStore.get();
        if (!token) {
          if (!cancelled) setState({ status: 'signed_out', token: null, me: null, capabilities, startupError: null });
          return;
        }
        setApiToken(token);
        try {
          const me = await get<MeDto>('/v1/me');
          if (!cancelled) setState({ status: 'signed_in', token, me, capabilities, startupError: null });
        } catch (err) {
          // Only the server saying the session or account has ended signs the app out. A network
          // blip or a server error (for example during a deploy) keeps the sign-in and shows
          // "Try again" below, instead of signing the person out.
          if (!endsSession(err)) throw err;
          setApiToken(null);
          await tokenStore.clear();
          const signedOutNotice = err instanceof ApiError && err.code === 'underage' ? err.message : null;
          if (!cancelled) setState({ status: 'signed_out', token: null, me: null, capabilities, startupError: null, signedOutNotice });
        }
      } catch (err) {
        if (!cancelled) {
          setState((s) => ({
            ...s,
            status: 'loading',
            startupError: err instanceof Error ? err.message : 'Cannot reach UNDO.',
          }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const value = useMemo<SessionApi>(
    () => ({
      ...state,
      async signIn(session) {
        setApiToken(session.token);
        await tokenStore.set(session.token);
        setState((s) => ({ ...s, status: 'signed_in', token: session.token, me: session.me, signedOutNotice: null }));
      },
      async signOut(options) {
        if (!options?.skipServer) {
          await forgetPushOnThisDevice({ server: true }).catch(() => undefined);
          await post(options?.everywhere ? '/v1/auth/logout-all' : '/v1/auth/logout').catch(() => undefined);
        }
        await clearLocal();
      },
      setMe(me) {
        setState((s) => ({ ...s, me }));
      },
      async refreshMe() {
        try {
          const me = await get<MeDto>('/v1/me');
          setState((s) => ({ ...s, me }));
          return me;
        } catch {
          return null;
        }
      },
      retryStartup() {
        setState((s) => ({ ...s, startupError: null }));
        setAttempt((a) => a + 1);
      },
    }),
    [state, clearLocal],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionApi {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}

/** The signed-in member. Only call inside screens that are protected by the router. */
export function useMe(): MeDto {
  const { me } = useSession();
  // Keeps the last known member for the single render between signing out and the router
  // removing the protected screen, so that render does not crash.
  const last = useRef(me);
  if (me) last.current = me;
  if (!last.current) throw new Error('useMe called while signed out');
  return last.current;
}

export const ONBOARDING_ROUTES = {
  verify_email: '/onboarding/verify-email',
  age_check: '/onboarding/age-check',
  profile: '/onboarding/profile',
  photos: '/onboarding/photos',
  preferences: '/onboarding/preferences',
  done: '/discover',
} as const;
