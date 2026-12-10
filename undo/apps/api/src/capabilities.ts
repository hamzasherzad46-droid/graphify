import { REALTIME_PATH, type CapabilitiesDto } from '@undo/shared';
import type { AppDeps } from './context';
import { ageProvider } from './age/routes';

/**
 * What this deployment can actually do. The app reads this and hides anything that is not
 * backed by a working integration, so there are no buttons that lead nowhere.
 */
export function capabilities(deps: AppDeps): CapabilitiesDto {
  return {
    environment: deps.config.env,
    auth: { email: true, phone: false, apple: false, google: false },
    email: {
      transport: deps.mailer.kind,
      deliversRealEmail: deps.mailer.kind === 'smtp',
      testInbox: deps.config.env !== 'production' && deps.mailer.kind === 'console',
    },
    ageAssurance: {
      provider: ageProvider(deps.config).id,
      highlyEffective: ageProvider(deps.config).highlyEffective,
      testMode: deps.config.ageIdentity?.testMode ?? false,
    },
    media: { storage: deps.storage.kind, moderation: deps.config.photoModeration },
    demoAccountsLikeBack: deps.config.demoAccountsLikeBack,
    realtime: { websocketPath: REALTIME_PATH, pubsub: deps.pubsub.kind },
    push: { web: true, vapidPublicKey: deps.config.push.keys.publicKey },
    features: {
      discovery: true,
      matching: true,
      messaging: true,
      voiceMessages: true,
      // Planner Lite: plans with a match (ideas, votes, calendar file). Nothing is booked or paid for.
      planner: true,
      wheel: true,
      wheelDailySpins: deps.config.wheel.dailyFreeSpins,
      mutuals: true,
      // Needs verified phone numbers, which need an SMS provider (docs/05-partnerships.md).
      contactDiscovery: false,
      // Built, but each stays off until its gate in docs/10-roadmap.md §10.5 is met (production
      // refuses to start with them on without the sign-off references).
      discoveryRange: deps.config.discoveryRange.enabled,
      sensitiveFilters: deps.config.sensitive.enabled,
      // AI Best Friend: needs an AI model connected (ANTHROPIC_API_KEY). Production also needs the
      // §10.5 sign-off and a dedicated encryption key.
      aiBestFriend: deps.config.companion.enabled && deps.companion !== null,
      // Spark and Profile Coach: on when Claude is connected (ANTHROPIC_API_KEY), unless switched off.
      spark: deps.config.ai.spark && deps.ai !== null,
      profileCoach: deps.config.ai.coach && deps.ai !== null,
      // Premium can be bought (on the web) once Stripe is set up. Premium given by an admin works
      // either way; GET /v1/premium says whether this person has it.
      premium: deps.config.premium.stripe !== null,
      // Meeting in person (docs/09): intros between your connections, the blind date pool, Right
      // Now and group plans. Venues and area search come from OpenStreetMap; event listings need
      // TICKETMASTER_API_KEY.
      matchmaker: true,
      blindDate: true,
      rightNow: true,
      irlPlans: true,
      irlEvents: deps.events !== null,
      placeSearch: !!deps.places?.search,
      venueSuggestions: !!deps.places?.venues,
      // Later phases. Each needs work or contracts listed in docs/10-roadmap.md.
      strangerChat: false,
    },
  };
}
