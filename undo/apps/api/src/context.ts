import type { Config } from './config';
import type { Pool } from './db';
import type { Mailer } from './mail';
import type { MediaStorage } from './media/storage';
import type { PubSub } from './realtime/pubsub';
import type { PushSender } from './push/sender';
import type { RateLimiter } from './rate-limit';

/** Everything the app needs from the outside world. Tests substitute in-memory versions. */
export interface AppDeps {
  config: Config;
  pool: Pool;
  mailer: Mailer;
  pubsub: PubSub;
  storage: MediaStorage;
  limiter: RateLimiter;
  push: PushSender;
}

export interface AuthContext {
  userId: string;
  sessionId: string;
  email: string;
  status: 'active' | 'suspended' | 'banned';
  suspendedUntil: Date | null;
  emailVerified: boolean;
  ageVerified: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext | null;
  }
}
