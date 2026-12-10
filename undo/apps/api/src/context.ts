import type { Config } from './config';
import type { Pool } from './db';
import type { Mailer } from './mail';
import type { MediaStorage } from './media/storage';
import type { PubSub } from './realtime/pubsub';
import type { PushSender } from './push/sender';
import type { RateLimiter } from './rate-limit';
import type { CompanionModel } from './companion/model';
import type { DatingAi } from './ai/model';
import type { PlacesProvider } from './places/provider';
import type { EventsProvider } from './irl/ticketmaster';

/** Everything the app needs from the outside world. Tests substitute in-memory versions. */
export interface AppDeps {
  config: Config;
  pool: Pool;
  mailer: Mailer;
  pubsub: PubSub;
  storage: MediaStorage;
  limiter: RateLimiter;
  push: PushSender;
  /** The AI behind AI Best Friend; null when this server has none. */
  companion: CompanionModel | null;
  /** The AI behind Spark and Profile Coach (Claude); null when no ANTHROPIC_API_KEY is set. */
  ai: DatingAi | null;
  /** Area search and venue suggestions (OpenStreetMap); null when switched off. */
  places: PlacesProvider | null;
  /** IRL event listings (Ticketmaster); null when no TICKETMASTER_API_KEY is set. */
  events: EventsProvider | null;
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
