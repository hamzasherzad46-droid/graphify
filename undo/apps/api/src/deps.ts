import { Redis } from 'ioredis';
import type { Config } from './config';
import type { AppDeps } from './context';
import { createPool } from './db';
import { ConsoleMailer, SmtpMailer } from './mail';
import { createStorage } from './media/storage';
import { MemoryPubSub, RedisPubSub } from './realtime/pubsub';
import { MemoryRateLimiter, RedisRateLimiter } from './rate-limit';
import { HttpPushSender } from './push/sender';

export interface RuntimeDeps extends AppDeps {
  close(): Promise<void>;
}

/** Wires real infrastructure from configuration. */
export function createDeps(config: Config): RuntimeDeps {
  const pool = createPool(config.databaseUrl, 20);
  const mailer =
    config.mail.transport === 'smtp' && config.mail.smtpUrl
      ? new SmtpMailer(config.mail.smtpUrl, config.mail.from)
      : new ConsoleMailer();
  const storage = createStorage(config, pool);
  const push = new HttpPushSender();
  // AI Best Friend's model adapter is not wired in yet (it needs Anthropic's SDK), so the feature
  // stays off and its screens stay hidden, whatever the configuration says.
  const companion = null;

  if (config.redisUrl) {
    const publisher = new Redis(config.redisUrl, { lazyConnect: false, maxRetriesPerRequest: 3 });
    const subscriber = new Redis(config.redisUrl, { lazyConnect: false });
    const pubsub = new RedisPubSub(publisher, subscriber);
    const limiter = new RedisRateLimiter(publisher, config.rateLimitScale);
    return {
      config,
      pool,
      mailer,
      storage,
      pubsub,
      limiter,
      push,
      companion,
      async close() {
        await pubsub.close();
        subscriber.disconnect();
        publisher.disconnect();
        await pool.end();
      },
    };
  }

  const pubsub = new MemoryPubSub();
  const limiter = new MemoryRateLimiter(config.rateLimitScale);
  return {
    config,
    pool,
    mailer,
    storage,
    pubsub,
    limiter,
    push,
    companion,
    async close() {
      await pubsub.close();
      await limiter.close();
      await pool.end();
    },
  };
}
