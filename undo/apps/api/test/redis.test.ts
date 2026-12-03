import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Redis } from 'ioredis';
import { RedisPubSub, type Envelope } from '../src/realtime/pubsub';
import { RedisRateLimiter } from '../src/rate-limit';
import { HttpError } from '../src/errors';

// Runs when TEST_REDIS_URL is set (CI provides a Redis service).
const url = process.env.TEST_REDIS_URL;

describe.skipIf(!url)('redis', () => {
  const conns: Redis[] = [];
  const conn = () => {
    const r = new Redis(url!);
    conns.push(r);
    return r;
  };
  let a: RedisPubSub;
  let b: RedisPubSub;
  beforeAll(() => {
    // Two "instances" of the API, each with its own connections.
    a = new RedisPubSub(conn(), conn());
    b = new RedisPubSub(conn(), conn());
  });
  afterAll(async () => {
    for (const c of conns) c.disconnect();
  });

  it('delivers events published on one instance to subscribers on another', async () => {
    const userId = crypto.randomUUID();
    const received = new Promise<Envelope>((resolve) => {
      void b.subscribe(userId, resolve);
    });
    await new Promise((r) => setTimeout(r, 100));
    await a.publish(userId, { kind: 'event', event: { type: 'pong' } });
    expect(await received).toEqual({ kind: 'event', event: { type: 'pong' } });
  });

  it('stops delivering after unsubscribe', async () => {
    const userId = crypto.randomUUID();
    const got: Envelope[] = [];
    const unsubscribe = await b.subscribe(userId, (e) => got.push(e));
    await unsubscribe();
    await a.publish(userId, { kind: 'revoke', sessionId: null });
    await new Promise((r) => setTimeout(r, 100));
    expect(got).toHaveLength(0);
  });

  it('shares rate-limit counters across instances', async () => {
    const key = crypto.randomUUID();
    const l1 = new RedisRateLimiter(conn());
    const l2 = new RedisRateLimiter(conn());
    await l1.hit('test', key, 2, 60);
    await l2.hit('test', key, 2, 60);
    const err = await l1.hit('test', key, 2, 60).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(429);
  });
});
