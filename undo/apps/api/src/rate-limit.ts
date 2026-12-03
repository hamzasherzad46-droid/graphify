import type { Redis } from 'ioredis';
import { tooManyRequests } from './errors';

export interface RateLimiter {
  readonly kind: 'memory' | 'redis';
  /**
   * Counts one hit for `key` in a fixed window. Throws a 429 HttpError once the (scaled)
   * limit is exceeded.
   */
  hit(bucket: string, key: string, limit: number, windowSeconds: number): Promise<void>;
  close(): Promise<void>;
}

export class MemoryRateLimiter implements RateLimiter {
  readonly kind = 'memory';
  private readonly windows = new Map<string, { count: number; resetAt: number }>();
  private readonly sweeper: NodeJS.Timeout;

  constructor(private readonly scale = 1) {
    this.sweeper = setInterval(() => {
      const now = Date.now();
      for (const [k, w] of this.windows) if (w.resetAt <= now) this.windows.delete(k);
    }, 60_000);
    this.sweeper.unref();
  }

  async hit(bucket: string, key: string, limit: number, windowSeconds: number): Promise<void> {
    const now = Date.now();
    const k = `${bucket}:${key}`;
    let w = this.windows.get(k);
    if (!w || w.resetAt <= now) {
      w = { count: 0, resetAt: now + windowSeconds * 1000 };
      this.windows.set(k, w);
    }
    w.count += 1;
    if (w.count > Math.ceil(limit * this.scale)) {
      throw tooManyRequests(Math.ceil((w.resetAt - now) / 1000));
    }
  }

  async close(): Promise<void> {
    clearInterval(this.sweeper);
  }
}

export class RedisRateLimiter implements RateLimiter {
  readonly kind = 'redis';
  constructor(
    private readonly redis: Redis,
    private readonly scale = 1,
  ) {}

  async hit(bucket: string, key: string, limit: number, windowSeconds: number): Promise<void> {
    const k = `undo:rl:${bucket}:${key}`;
    const result = await this.redis.multi().incr(k).expire(k, windowSeconds, 'NX').ttl(k).exec();
    const count = Number(result?.[0]?.[1] ?? 0);
    const ttl = Number(result?.[2]?.[1] ?? windowSeconds);
    if (count > Math.ceil(limit * this.scale)) {
      throw tooManyRequests(ttl > 0 ? ttl : windowSeconds);
    }
  }

  async close(): Promise<void> {
    // The Redis connection is owned and closed by the caller.
  }
}
