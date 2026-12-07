import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import { REALTIME_AUTH_TIMEOUT_MS, REALTIME_PATH, type ClientEvent, type ServerEvent } from '@undo/shared';
import type { AppDeps } from '../context';
import { lookupSession } from '../auth/sessions';
import { membershipOf } from '../messaging/routes';
import type { Unsubscribe } from './pubsub';

const HEARTBEAT_MS = 25_000;
const TYPING_THROTTLE_MS = 2_000;

// Close codes in the 4000-4999 range are application-defined.
export const CLOSE_UNAUTHENTICATED = 4401;
export const CLOSE_FORBIDDEN = 4403;
export const CLOSE_AUTH_TIMEOUT = 4408;

/**
 * Realtime channel. The client connects, then sends {type:'auth', token} within five seconds
 * (tokens are never put in URLs, where they would end up in logs). After that the server pushes
 * match, message, reaction, read and typing events for that person.
 */
export function registerRealtime(app: FastifyInstance, deps: AppDeps): void {
  const { pool, pubsub, limiter } = deps;

  app.get(REALTIME_PATH, { websocket: true }, (socket: WebSocket, req) => {
    let userId: string | null = null;
    let sessionId: string | null = null;
    let unsubscribe: Unsubscribe | null = null;
    let alive = true;
    let closed = false;
    const lastTyping = new Map<string, number>();
    // Whether this window is on screen (the app says so); pushes aren't sent while one is.
    const connectionId = randomUUID();
    let visible = false;
    let presenceWrittenAt = 0;
    const writePresence = async (force: boolean) => {
      if (!userId) return;
      const now = Date.now();
      if (!force && now - presenceWrittenAt < 20_000) return;
      presenceWrittenAt = now;
      await pool
        .query(
          `insert into realtime_presence (connection_id, user_id, visible, seen_at) values ($1, $2, $3, now())
           on conflict (connection_id) do update set visible = excluded.visible, seen_at = now()`,
          [connectionId, userId, visible],
        )
        .catch(() => undefined);
    };

    const send = (event: ServerEvent) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(event));
    };
    const close = (code: number, reason: string) => {
      if (socket.readyState === socket.OPEN || socket.readyState === socket.CONNECTING) socket.close(code, reason);
    };

    const authTimer = setTimeout(() => {
      if (!userId) close(CLOSE_AUTH_TIMEOUT, 'auth timeout');
    }, REALTIME_AUTH_TIMEOUT_MS);

    const heartbeat = setInterval(() => {
      if (!alive) {
        socket.terminate();
        return;
      }
      alive = false;
      socket.ping();
    }, HEARTBEAT_MS);
    socket.on('pong', () => {
      alive = true;
      if (visible) void writePresence(false);
    });

    socket.on('close', () => {
      closed = true;
      clearTimeout(authTimer);
      clearInterval(heartbeat);
      if (unsubscribe) void unsubscribe();
      if (userId) void pool.query(`delete from realtime_presence where connection_id = $1`, [connectionId]).catch(() => undefined);
    });

    limiter.hit('ws-connect', req.ip, 60, 60).catch(() => close(CLOSE_FORBIDDEN, 'rate limited'));

    socket.on('message', async (raw) => {
      let msg: ClientEvent;
      try {
        msg = JSON.parse(raw.toString()) as ClientEvent;
      } catch {
        send({ type: 'error', code: 'bad_message', message: 'Messages must be JSON.' });
        return;
      }

      if (!userId) {
        if (msg.type !== 'auth' || typeof msg.token !== 'string') {
          close(CLOSE_UNAUTHENTICATED, 'authenticate first');
          return;
        }
        const ctx = await lookupSession(pool, msg.token).catch(() => null);
        if (!ctx) {
          send({ type: 'error', code: 'unauthenticated', message: 'Your session has expired.' });
          close(CLOSE_UNAUTHENTICATED, 'invalid session');
          return;
        }
        if (ctx.status === 'banned') {
          close(CLOSE_FORBIDDEN, 'account closed');
          return;
        }
        if (closed) return;
        userId = ctx.userId;
        sessionId = ctx.sessionId;
        clearTimeout(authTimer);
        unsubscribe = await pubsub.subscribe(ctx.userId, (envelope) => {
          if (envelope.kind === 'revoke') {
            if (envelope.sessionId === null || envelope.sessionId === sessionId) {
              send({ type: 'session.revoked' });
              close(CLOSE_UNAUTHENTICATED, 'session revoked');
            }
            return;
          }
          send(envelope.event);
        });
        if (closed) {
          await unsubscribe();
          return;
        }
        send({ type: 'ready', userId: ctx.userId });
        return;
      }

      if (msg.type === 'ping') {
        send({ type: 'pong' });
        return;
      }
      if (msg.type === 'presence' && typeof msg.visible === 'boolean') {
        const changed = msg.visible !== visible;
        visible = msg.visible;
        await writePresence(changed);
        // The window may have closed while the row was being written.
        if (closed) await pool.query(`delete from realtime_presence where connection_id = $1`, [connectionId]).catch(() => undefined);
        return;
      }
      if (msg.type === 'typing' && typeof msg.conversationId === 'string') {
        const now = Date.now();
        if (now - (lastTyping.get(msg.conversationId) ?? 0) < TYPING_THROTTLE_MS) return;
        lastTyping.set(msg.conversationId, now);
        const membership = await membershipOf(pool, userId, msg.conversationId).catch(() => null);
        // Typing indicators are only shared when both people have them switched on.
        if (!membership || !membership.typing) return;
        await pubsub.publish(membership.otherId, {
          kind: 'event',
          event: { type: 'typing', conversationId: msg.conversationId, userId },
        });
      }
    });
  });
}
