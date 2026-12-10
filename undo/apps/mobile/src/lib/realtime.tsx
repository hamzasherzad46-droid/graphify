import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { REALTIME_PATH, type ServerEvent } from '@undo/shared';
import { API_URL } from './config';
import {
  addGroupMessage,
  applyPlan,
  hasCompanionMessage,
  keys,
  refreshPausedSpark,
  replaceMessage,
  setOtherLastRead,
  setReaction,
  upsertCompanionMessages,
  upsertMessage,
} from './cache';
import { useSession } from './session';

type Listener = (event: ServerEvent) => void;

/** Whether UNDO is on screen right now (the server holds back notifications while it is). */
function onScreen(): boolean {
  if (Platform.OS === 'web') return globalThis.document?.visibilityState !== 'hidden';
  return AppState.currentState === 'active';
}

interface RealtimeApi {
  connected: boolean;
  subscribe(listener: Listener): () => void;
  sendTyping(conversationId: string): void;
}

const RealtimeContext = createContext<RealtimeApi | null>(null);

/**
 * One WebSocket per signed-in app. It authenticates with the session token in the first message
 * (never in the URL), keeps the React Query cache in step with server events, and reconnects with
 * backoff when the network drops or the app returns to the foreground.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { token, me, signOut } = useSession();
  const qc = useQueryClient();
  const listeners = useRef(new Set<Listener>());
  const socketRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const myId = me?.user.id ?? null;
  // Kept in a ref so profile updates (which recreate signOut) do not reconnect the socket.
  const signOutRef = useRef(signOut);
  signOutRef.current = signOut;

  useEffect(() => {
    if (!token || !myId) return;
    let stopped = false;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Only after `ready`: until then the server takes nothing but the auth message.
    let ready = false;
    const sendPresence = () => {
      const ws = socketRef.current;
      if (ready && ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'presence', visible: onScreen() }));
    };

    const handle = (event: ServerEvent) => {
      switch (event.type) {
        case 'message.created':
          upsertMessage(qc, event.message);
          void qc.invalidateQueries({ queryKey: keys.conversations });
          refreshPausedSpark(qc, event.message.conversationId);
          break;
        case 'message.updated':
          replaceMessage(qc, event.message);
          void qc.invalidateQueries({ queryKey: keys.conversations });
          break;
        case 'message.reaction':
          setReaction(qc, event.conversationId, event.messageId, event.userId, event.emoji);
          break;
        case 'conversation.read':
          if (event.userId !== myId) setOtherLastRead(qc, event.conversationId, event.upToMessageId);
          void qc.invalidateQueries({ queryKey: keys.conversations });
          break;
        case 'match.created':
          void qc.invalidateQueries({ queryKey: keys.conversations });
          break;
        case 'match.removed':
          qc.removeQueries({ queryKey: keys.messages(event.conversationId) });
          qc.removeQueries({ queryKey: keys.chatPlan(event.conversationId) });
          qc.removeQueries({ queryKey: keys.spark(event.conversationId) });
          qc.removeQueries({ queryKey: keys.meetup(event.conversationId) });
          void qc.invalidateQueries({ queryKey: keys.blindDate });
          void qc.invalidateQueries({ queryKey: keys.conversations });
          void qc.invalidateQueries({ queryKey: keys.plans });
          void qc.invalidateQueries({ queryKey: ['plan'] });
          break;
        case 'plan.updated':
          applyPlan(qc, event.plan);
          break;
        case 'spark.updated':
          void qc.invalidateQueries({ queryKey: keys.spark(event.conversationId) });
          break;
        case 'intros.changed':
          void qc.invalidateQueries({ queryKey: keys.intros });
          break;
        case 'meetup.updated':
          void qc.invalidateQueries({ queryKey: keys.meetup(event.conversationId) });
          // A reveal changes which photos the chat list shows.
          void qc.invalidateQueries({ queryKey: keys.conversations });
          void qc.invalidateQueries({ queryKey: keys.blindDate });
          break;
        case 'blind.changed':
          void qc.invalidateQueries({ queryKey: keys.blindDate });
          break;
        case 'right_now.changed':
          void qc.invalidateQueries({ queryKey: keys.rightNow });
          break;
        case 'group_plan.updated':
          void qc.invalidateQueries({ queryKey: keys.groupPlans });
          void qc.invalidateQueries({ queryKey: keys.groupPlan(event.planId) });
          break;
        case 'group_message.created':
          addGroupMessage(qc, event.message);
          void qc.invalidateQueries({ queryKey: keys.groupPlans });
          break;
        case 'companion.reply':
          if (hasCompanionMessage(qc, event.message.id)) upsertCompanionMessages(qc, [event.message]);
          else void qc.invalidateQueries({ queryKey: keys.companionMessages });
          break;
        case 'session.revoked':
          stopped = true;
          void signOutRef.current({ skipServer: true });
          break;
        default:
          break;
      }
      for (const l of listeners.current) l(event);
    };

    const connect = () => {
      if (stopped) return;
      const ws = new WebSocket(`${API_URL.replace(/^http/, 'ws')}${REALTIME_PATH}`);
      socketRef.current = ws;
      ready = false;
      ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token }));
      ws.onmessage = (msg) => {
        let event: ServerEvent;
        try {
          event = JSON.parse(String(msg.data)) as ServerEvent;
        } catch {
          return;
        }
        if (event.type === 'ready') {
          retry = 0;
          ready = true;
          setConnected(true);
          sendPresence();
          // Catch up on anything missed while disconnected.
          void qc.invalidateQueries({ queryKey: keys.conversations });
          void qc.invalidateQueries({ queryKey: ['messages'] });
          void qc.invalidateQueries({ queryKey: ['chat-plan'] });
          void qc.invalidateQueries({ queryKey: ['plan'] });
          void qc.invalidateQueries({ queryKey: keys.plans });
          void qc.invalidateQueries({ queryKey: keys.companionMessages });
          void qc.invalidateQueries({ queryKey: ['spark'] });
          void qc.invalidateQueries({ queryKey: ['meetup'] });
          void qc.invalidateQueries({ queryKey: keys.intros });
          void qc.invalidateQueries({ queryKey: keys.blindDate });
          void qc.invalidateQueries({ queryKey: keys.rightNow });
          void qc.invalidateQueries({ queryKey: keys.groupPlans });
          void qc.invalidateQueries({ queryKey: ['group-plan'] });
          void qc.invalidateQueries({ queryKey: ['group-messages'] });
          return;
        }
        handle(event);
      };
      ws.onclose = (e) => {
        setConnected(false);
        if (socketRef.current === ws) {
          socketRef.current = null;
          ready = false;
        }
        if (stopped || e.code === 4401 || e.code === 4403) return;
        const delay = Math.min(30_000, 1000 * 2 ** retry);
        retry += 1;
        timer = setTimeout(connect, delay);
      };
    };

    connect();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !socketRef.current && !stopped) {
        if (timer) clearTimeout(timer);
        retry = 0;
        connect();
      }
      sendPresence();
    });
    // In a browser, switching tabs or locking the phone hides the page without changing AppState everywhere.
    const doc = Platform.OS === 'web' ? globalThis.document : undefined;
    doc?.addEventListener('visibilitychange', sendPresence);

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      sub.remove();
      doc?.removeEventListener('visibilitychange', sendPresence);
      socketRef.current?.close();
      socketRef.current = null;
      setConnected(false);
    };
  }, [token, myId, qc]);

  const api = useMemo<RealtimeApi>(
    () => ({
      connected,
      subscribe(listener) {
        listeners.current.add(listener);
        return () => {
          listeners.current.delete(listener);
        };
      },
      sendTyping(conversationId) {
        const ws = socketRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'typing', conversationId }));
      },
    }),
    [connected],
  );

  return <RealtimeContext.Provider value={api}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeApi {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used inside RealtimeProvider');
  return ctx;
}

/** Runs `handler` for every realtime event while the component is mounted. */
export function useRealtimeEvent(handler: Listener): void {
  const { subscribe } = useRealtime();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => subscribe((e) => ref.current(e)), [subscribe]);
}
