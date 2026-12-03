import { EventEmitter } from 'node:events';
import type { Redis } from 'ioredis';
import type { ServerEvent } from '@undo/shared';

/**
 * What travels on a user's channel: either an event to forward to their sockets, or an
 * instruction to close sockets belonging to revoked sessions (null = every session).
 */
export type Envelope = { kind: 'event'; event: ServerEvent } | { kind: 'revoke'; sessionId: string | null };

export type Unsubscribe = () => Promise<void>;

export interface PubSub {
  readonly kind: 'memory' | 'redis';
  publish(userId: string, envelope: Envelope): Promise<void>;
  subscribe(userId: string, handler: (envelope: Envelope) => void): Promise<Unsubscribe>;
  close(): Promise<void>;
}

/** Single-process fan-out. Correct for one API instance; production uses Redis. */
export class MemoryPubSub implements PubSub {
  readonly kind = 'memory';
  private readonly emitter = new EventEmitter();
  constructor() {
    this.emitter.setMaxListeners(0);
  }
  async publish(userId: string, envelope: Envelope): Promise<void> {
    // Serialise like Redis does, so handlers never share object references.
    const copy = JSON.parse(JSON.stringify(envelope)) as Envelope;
    this.emitter.emit(userId, copy);
  }
  async subscribe(userId: string, handler: (envelope: Envelope) => void): Promise<Unsubscribe> {
    this.emitter.on(userId, handler);
    return async () => {
      this.emitter.off(userId, handler);
    };
  }
  async close(): Promise<void> {
    this.emitter.removeAllListeners();
  }
}

const channelFor = (userId: string) => `undo:user:${userId}`;

/**
 * Redis fan-out across API instances. Uses one subscriber connection per process and
 * reference-counts channel subscriptions locally.
 */
export class RedisPubSub implements PubSub {
  readonly kind = 'redis';
  private readonly handlers = new Map<string, Set<(envelope: Envelope) => void>>();

  constructor(
    private readonly publisher: Redis,
    private readonly subscriber: Redis,
  ) {
    this.subscriber.on('message', (channel: string, raw: string) => {
      const set = this.handlers.get(channel);
      if (!set) return;
      let envelope: Envelope;
      try {
        envelope = JSON.parse(raw) as Envelope;
      } catch {
        return;
      }
      for (const h of set) h(envelope);
    });
  }

  async publish(userId: string, envelope: Envelope): Promise<void> {
    await this.publisher.publish(channelFor(userId), JSON.stringify(envelope));
  }

  async subscribe(userId: string, handler: (envelope: Envelope) => void): Promise<Unsubscribe> {
    const channel = channelFor(userId);
    let set = this.handlers.get(channel);
    if (!set) {
      set = new Set();
      this.handlers.set(channel, set);
      await this.subscriber.subscribe(channel);
    }
    set.add(handler);
    return async () => {
      const current = this.handlers.get(channel);
      if (!current) return;
      current.delete(handler);
      if (current.size === 0) {
        this.handlers.delete(channel);
        await this.subscriber.unsubscribe(channel).catch(() => undefined);
      }
    };
  }

  async close(): Promise<void> {
    this.handlers.clear();
  }
}
