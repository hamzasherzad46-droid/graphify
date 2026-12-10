import type { InterestCategory } from './interests';
import type { CompanionTone, DiscoveryMode, Gender, IntentTag, Reaction, ReportCategory, VoiceSetting } from './schemas';
import type { EthnicGroup, SkinTone } from './sensitive';
import type { MusicMatch, SongDto } from './soundtrack';
import type { MatchOrigin } from './irl';

// Response shapes returned by the API. Kept as plain TypeScript types: the server builds them,
// the client consumes them, and tests assert on them.

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    /** Field-level validation messages, keyed by dotted path. */
    fields?: Record<string, string>;
  };
}

export type OnboardingStep = 'verify_email' | 'age_check' | 'profile' | 'photos' | 'preferences' | 'done';

export type AgeStatus = 'unverified' | 'pending' | 'verified' | 'failed';

/** POST /v1/age/checks: a new age check. `url` is Stripe's page to open (single use, never stored). */
export interface AgeCheckStartDto {
  checkId: string;
  provider: 'development' | 'stripe_identity';
  method: string;
  highlyEffective: boolean;
  label: string;
  url: string | null;
}

/**
 * GET /v1/age/checks/latest: where your newest age check stands, brought up to date from the provider.
 * "waiting": not finished on Stripe's page yet. "processing": Stripe is still checking.
 * "retry": that attempt didn't pass (see `message`); start a new one. "expired": it was cancelled or replaced.
 */
export interface AgeCheckStateDto {
  checkId: string | null;
  status: 'none' | 'waiting' | 'processing' | 'passed' | 'retry' | 'expired' | 'error';
  message: string | null;
  me: MeDto;
}

export interface PhotoDto {
  id: string;
  position: number;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason: string | null;
  url: string;
  thumbUrl: string;
}

/** A prompt answered on a profile. `question` is the wording from PROFILE_PROMPTS. */
export interface ProfilePromptDto {
  promptId: string;
  question: string;
  answer: string;
}

export interface ProfileDto {
  displayName: string;
  bio: string;
  gender: Gender;
  /** What they're here for: any of relationship, casual and friends. */
  intents: IntentTag[];
  /** Up to three, in the order chosen. */
  prompts: ProfilePromptDto[];
  /** Up to six songs, in the order chosen. */
  soundtrack: SongDto[];
  languages: string[];
  interests: string[];
  countryCode: string;
  city: string;
  hasLocation: boolean;
  visible: boolean;
}

export interface PreferencesDto {
  seekGenders: Gender[];
  ageMin: number;
  ageMax: number;
  maxDistanceKm: number;
  /** Only people who speak at least one of your languages. */
  sharedLanguageOnly: boolean;
}

export interface PrivacyDto {
  showDistance: boolean;
  readReceipts: boolean;
  typingIndicators: boolean;
  showActiveStatus: boolean;
  /** Whether your connections can see you as a shared connection (and meet people through you). */
  showAsMutual: boolean;
  /** Whether friends (your connections) can introduce you to someone (Matchmaker). */
  allowIntros: boolean;
  /** Who can send you voice notes, and whether a new match must open with one (Voice First). */
  voiceMessages: VoiceSetting;
}

export interface MeDto {
  user: {
    id: string;
    email: string;
    emailVerified: boolean;
    age: number;
    ageStatus: AgeStatus;
    status: 'active' | 'suspended' | 'banned';
    isStaff: boolean;
    createdAt: string;
  };
  profile: ProfileDto | null;
  photos: PhotoDto[];
  preferences: PreferencesDto | null;
  privacy: PrivacyDto;
  nextStep: OnboardingStep;
}

export interface SessionDto {
  token: string;
  expiresAt: string;
  me: MeDto;
}

export interface PublicPhotoDto {
  id: string;
  url: string;
  thumbUrl: string;
}

export interface PersonCardDto {
  userId: string;
  displayName: string;
  age: number;
  gender: Gender;
  intents: IntentTag[];
  bio: string;
  prompts: ProfilePromptDto[];
  interests: string[];
  languages: string[];
  city: string;
  countryCode: string;
  /** Rounded, snapped distance in km; null when unknown or hidden by the person. */
  distanceKm: number | null;
  /** Coarse activity hint; null when the person hides active status. */
  activeRecently: boolean | null;
  photos: PublicPhotoDto[];
  /** They use Voice First: a new match says hi to them with a voice note. */
  voiceFirst: boolean;
  /** Up to six songs, in the order they chose. */
  soundtrack: SongDto[];
  /** How close their soundtrack is to yours; null unless you both have at least one song. */
  musicMatch: MusicMatch | null;
  /** A blind date: their photos stay hidden (photos is empty) until you both reveal them after the date. */
  photosHidden?: boolean;
}

export interface DiscoveryCardDto extends PersonCardDto {
  /** Plain-language reasons this person is shown. */
  reasons: string[];
  /** Interests both people share (slugs). */
  sharedInterests: string[];
}

/** Someone who liked you and you haven't decided on yet (UNDUX). */
export interface LikeCardDto extends DiscoveryCardDto {
  likedAt: string;
}

/** GET /v1/likes. Everyone sees how many; only UNDUX members see who. */
export interface LikesDto {
  /** People who liked you that you haven't liked or passed on, who you could still match with. */
  count: number;
  /** True with UNDUX: `people` lists them (the newest 100). Otherwise `people` is always empty. */
  unlocked: boolean;
  people: LikeCardDto[];
}

/** POST /v1/swipes/undo-pass (UNDUX): the person whose pass was undone, back in the deck. */
export interface UndoPassResultDto {
  person: DiscoveryCardDto;
}

export interface DiscoveryResponseDto {
  mode: DiscoveryMode;
  /** How this mode selects people, shown in the app's "How this works" sheet. */
  explanation: string;
  cards: DiscoveryCardDto[];
}

/** One slice of the Discovery Wheel: a hint about one real person, never their photo or name. */
export interface WheelSegmentDto {
  label: string;
  category: InterestCategory | null;
}

export interface WheelSpinDto {
  spinId: string;
  mode: DiscoveryMode;
  /** The people on the wheel for this spin, in clockwise order from the pointer. */
  segments: WheelSegmentDto[];
  /** Where the wheel stops. The server chose it before the wheel started turning. */
  resultIndex: number;
  person: DiscoveryCardDto;
  createdAt: string;
}

export interface WheelAllowanceDto {
  /** Spins a day; null means no daily limit (UNDUX). */
  daily: number | null;
  used: number;
  /** Null when there is no daily limit. */
  left: number | null;
  /** When today's spins come back (midnight in `timeZone`). */
  resetsAt: string;
  timeZone: string;
  /** True when `daily` is a paid allowance (UNDO+ or UNDUX). */
  premium: boolean;
  /** The paid tier behind the allowance, or null without one. */
  tier: PremiumTier | null;
  /** Spins a day without UNDO+ or UNDUX. */
  freeDaily: number;
  /** The most spins anyone can make in an hour, to stop automated use. */
  perHour: number;
}

export interface WheelStateDto {
  allowance: WheelAllowanceDto;
  /** How each mode fills the wheel and picks where it stops, shown in "How the wheel works". */
  explanations: Record<DiscoveryMode, string>;
  /** Today's latest spin if you have not liked or passed on that person yet. */
  pending: WheelSpinDto | null;
}

export interface WheelSpinResultDto {
  /** Null when nobody fits right now; the spin is then not counted. */
  spin: WheelSpinDto | null;
  allowance: WheelAllowanceDto;
}

/** Someone you are connected with (or have a pending request with) in Mutuals. */
export interface ConnectionPersonDto {
  userId: string;
  displayName: string;
  city: string | null;
  thumbUrl: string | null;
  /** When the request was sent, or when it was accepted for connections. */
  since: string;
}

export interface ConnectionsDto {
  /** Your personal code, shown as XXXX-XXXX. */
  code: string;
  /** A link that opens the app on the "send a request" screen for your code. */
  link: string;
  connections: ConnectionPersonDto[];
  /** Requests waiting for you to accept or decline. */
  incoming: ConnectionPersonDto[];
  /** Requests you sent that have not been answered. */
  outgoing: ConnectionPersonDto[];
}

export interface ConnectResultDto {
  status: 'requested' | 'connected';
  person: ConnectionPersonDto;
}

export interface MutualCardDto extends DiscoveryCardDto {
  /** How many of your connections are also connected to this person. */
  mutualCount: number;
  /** First names of up to three of those shared connections. */
  mutualNames: string[];
}

export interface MutualsResponseDto {
  explanation: string;
  connectionCount: number;
  cards: MutualCardDto[];
}

export interface SwipeResultDto {
  matched: boolean;
  match: MatchDto | null;
}

export interface MatchDto {
  matchId: string;
  conversationId: string;
  matchedAt: string;
  /** How they matched: a mutual like, a friend's intro, a blind date or Right Now. */
  origin: MatchOrigin;
  other: PersonCardDto;
}

export interface MessageImageDto {
  /** Photos are checked before they are delivered; only approved photos can be opened by the recipient. */
  status: 'pending' | 'approved' | 'rejected';
  /** Signed link to the photo: for the sender always, for the recipient only once approved. */
  url: string | null;
  /** Signed link to a tiny blurred copy, shown until the recipient taps to view. Null until approved. */
  previewUrl: string | null;
  width: number;
  height: number;
  /** Why it was not delivered (shown to the sender only). */
  rejectionReason: string | null;
}

export interface MessageVoiceDto {
  /** Signed link to the recording (16 kHz mono WAV). */
  url: string;
  durationMs: number;
  /** Loudness of equal slices of the recording, 0 to 100, for drawing the waveform. */
  peaks: number[];
}

export interface MessageDto {
  id: string;
  conversationId: string;
  senderId: string | null;
  clientId: string;
  kind: 'text' | 'image' | 'voice';
  /** Empty for photos and voice messages. */
  body: string;
  hasLink: boolean;
  createdAt: string;
  reactions: Array<{ userId: string; emoji: Reaction }>;
  image: MessageImageDto | null;
  voice: MessageVoiceDto | null;
}

export interface ConversationSummaryDto {
  conversationId: string;
  matchId: string;
  matchedAt: string;
  origin: MatchOrigin;
  other: PersonCardDto;
  lastMessage: MessageDto | null;
  unreadCount: number;
}

export interface MessagesPageDto {
  messages: MessageDto[];
  /** Highest message id the other person has read; null if receipts are off for either person. */
  otherLastReadMessageId: string | null;
  hasMore: boolean;
  /** Whether the other person accepts voice messages (their privacy setting). */
  otherAcceptsVoice: boolean;
  /**
   * The other person uses Voice First and hasn't written to you yet: until they reply you can only
   * send them voice notes of 5 to 60 seconds (no text, photos or plans).
   */
  voiceFirst: boolean;
}

export interface BlockedUserDto {
  userId: string;
  displayName: string | null;
  blockedAt: string;
}

export interface CapabilitiesDto {
  environment: 'development' | 'test' | 'production';
  auth: { email: boolean; phone: boolean; apple: boolean; google: boolean };
  email: {
    transport: 'console' | 'smtp' | 'memory';
    deliversRealEmail: boolean;
    /** Development only: emails are readable in the app's test inbox instead of being sent. */
    testInbox: boolean;
  };
  ageAssurance: {
    /** "development" is a self-declaration stand-in; "stripe_identity" checks a photo ID against a live selfie. */
    provider: 'development' | 'stripe_identity';
    /** True only for a vendor method Ofcom recognises as capable of being highly effective. */
    highlyEffective: boolean;
    /** Stripe's test mode: no real ID is checked, and Stripe's page offers made-up results. */
    testMode: boolean;
  };
  media: { storage: 'local' | 'database' | 's3'; moderation: 'manual' | 'auto_approve_development' };
  /** Development only: seeded demo accounts like back anyone who likes them and accept connection requests. */
  demoAccountsLikeBack: boolean;
  realtime: { websocketPath: string; pubsub: 'memory' | 'redis' };
  /** Web Push: the key a browser subscribes with (the server's VAPID public key). */
  push: { web: boolean; vapidPublicKey: string };
  features: {
    discovery: boolean;
    matching: boolean;
    messaging: boolean;
    /** Voice messages in chat (recorded in the app, up to a minute). */
    voiceMessages: boolean;
    wheel: boolean;
    /** Free spins per day on the Discovery Wheel (0 when the wheel is off). */
    wheelDailySpins: number;
    strangerChat: boolean;
    mutuals: boolean;
    /** Finding connections from phone contacts (needs verified phone numbers). */
    contactDiscovery: boolean;
    /** Private discovery range (engagement bands). Off until the fairness gate in docs/10-roadmap.md §10.5 is met. */
    discoveryRange: boolean;
    /** Consented ethnicity and skin-tone filters. Off until the gate in docs/10-roadmap.md §10.5 is met. */
    sensitiveFilters: boolean;
    aiBestFriend: boolean;
    /** Spark: an AI host asks two matches the same question (needs Claude connected on the server). */
    spark: boolean;
    /** Profile Coach: AI feedback on photos, bio and prompt answers (needs Claude connected on the server). */
    profileCoach: boolean;
    /** Planner Lite: plan something with a match (ideas, votes, calendar file). No booking or payment. */
    planner: boolean;
    premium: boolean;
    /** Matchmaker: introduce two of your connections. */
    matchmaker: boolean;
    /** Blind Date pool (verified people only). */
    blindDate: boolean;
    /** Right Now: available for the next 1 to 4 hours (verified people only). */
    rightNow: boolean;
    /** IRL events near you (needs an event listings key on the server). */
    irlEvents: boolean;
    /** IRL group plans: host a plan, others ask to join, a group chat for those approved. */
    irlPlans: boolean;
    /** Searching for an area by name (OpenStreetMap Nominatim). */
    placeSearch: boolean;
    /** Public venue suggestions for meeting (OpenStreetMap, through Overpass). */
    venueSuggestions: boolean;
  };
}

export type PlanVote = 'yes' | 'no';

export interface PlanIdeaDto {
  id: string;
  title: string;
  place: string | null;
  startsAt: string;
  proposedByMe: boolean;
  myVote: PlanVote | null;
  theirVote: PlanVote | null;
}

/** A plan between two matched people, as one of them sees it. */
export interface PlanDto {
  id: string;
  matchId: string;
  conversationId: string;
  title: string;
  /** 'past' is a confirmed plan whose time has gone (6 hours after the start). */
  status: 'planning' | 'confirmed' | 'cancelled' | 'past';
  startedByMe: boolean;
  other: { userId: string; displayName: string | null };
  ideas: PlanIdeaDto[];
  chosenIdeaId: string | null;
  createdAt: string;
  updatedAt: string;
  /** Signed link to an iCalendar file for the confirmed plan (valid for an hour or two). */
  calendarUrl: string | null;
}

/** Development only: emails that would have been sent to the signed-in member. */
export interface DevInboxDto {
  messages: Array<{ subject: string; text: string; sentAt: string }>;
}

export interface ReportSummaryDto {
  id: string;
  category: ReportCategory;
  priority: number;
  status: 'open' | 'actioned' | 'dismissed';
  context: 'profile' | 'conversation' | 'other';
  details: string;
  createdAt: string;
  reporterId: string | null;
  reportedUserId: string | null;
  reportedUser: { displayName: string | null; email: string | null; status: string | null };
}

export interface ReportEvidenceMessage {
  id: string;
  fromReporter: boolean;
  body: string;
  /** A copy of a photo sent in the chat, kept with the report. */
  imageUrl: string | null;
  /** A copy of a voice message sent in the chat, kept with the report. */
  audioUrl: string | null;
  /** True for a plan they started or an idea they suggested (shown in the message list in time order). */
  plan?: boolean;
  /** True for a Spark answer (both of them could see it), written out with its question. */
  spark?: boolean;
  createdAt: string;
}

export interface ReportDetailDto extends ReportSummaryDto {
  snapshot: {
    displayName: string | null;
    bio: string | null;
    /** Their prompt answers when the report was made (empty for reports made before prompts existed). */
    prompts: Array<{ question: string; answer: string }>;
    /** Their soundtrack when the report was made, as "Title by Artist" (empty before soundtracks existed). */
    songs: string[];
    city: string | null;
    photos: Array<{ url: string }>;
  };
  messages: ReportEvidenceMessage[];
  priorActions: Array<{ action: string; reason: string; createdAt: string }>;
  resolution: { action: string; note: string; resolvedAt: string } | null;
}

// ---------------------------------------------------------------------------
// Ethnicity and skin tone (optional, consented; see sensitive.ts)
// ---------------------------------------------------------------------------

export interface SensitiveDto {
  /** Whether this deployment lets people share these details. Withdrawing always works. */
  available: boolean;
  /** The wording version someone must agree to now. */
  consentVersion: string;
  /** The agreement in force, or null. `current` is false when the wording has changed since. */
  consent: { version: string; grantedAt: string; current: boolean } | null;
  attributes: { ethnicGroups: EthnicGroup[]; skinTone: SkinTone | null };
  preferences: { ethnicGroups: EthnicGroup[]; skinTones: SkinTone[] };
}

/** One group in the fairness audit. Groups under the minimum size are suppressed, not shown. */
export interface FairnessGroupDto {
  group: string;
  label: string;
  suppressed: boolean;
  /** Null when suppressed. */
  people: number | null;
  meanBand: number | null;
  /** Percentage of the group in each band, 1 to 10. Null when suppressed. */
  bandShares: number[] | null;
}

export interface FairnessAuditDto {
  generatedAt: string;
  rangeEnabled: boolean;
  minGroupSize: number;
  windowDays: number;
  /** People with enough history to have a band of their own. Everyone else is in the middle band. */
  peopleWithBands: number;
  byGender: FairnessGroupDto[];
  /** Only people who consented and shared a group. Someone who shared two groups counts in both. */
  byEthnicGroup: FairnessGroupDto[];
}

/** A chat photo waiting for a moderator. */
export interface PendingChatPhotoDto {
  messageId: string;
  conversationId: string;
  senderId: string | null;
  senderName: string | null;
  url: string;
  sentAt: string;
}

// ---- Moderation console (Phase 2) ----

export interface StaffTwoStepDto {
  role: 'moderator' | 'admin';
  /** Whether this deployment requires the second step (production always does). */
  required: boolean;
  setUp: boolean;
  /** Whether this session has passed the second step recently enough to use staff tools. */
  verified: boolean;
  verifiedUntil: string | null;
  recoveryCodesLeft: number;
}

export interface StaffTwoStepSetupDto {
  /** Base32 secret to type into an authenticator app. */
  secret: string;
  /** otpauth:// link: opens an authenticator app on this device, or is shown as a QR code. */
  otpauthUrl: string;
}

export interface StaffRecoveryCodesDto {
  recoveryCodes: string[];
}

export interface QueueStat {
  waiting: number;
  oldestAt: string | null;
}

export interface ModerationOverviewDto {
  role: 'moderator' | 'admin';
  reports: QueueStat & { byPriority: Record<string, number> };
  profilePhotos: QueueStat;
  chatPhotos: QueueStat;
}

export interface AdminUserSummaryDto {
  userId: string;
  email: string;
  displayName: string | null;
  status: 'active' | 'suspended' | 'banned';
  createdAt: string;
  staffRole: 'moderator' | 'admin' | null;
}

export interface AdminUserDetailDto extends AdminUserSummaryDto {
  suspendedUntil: string | null;
  emailVerified: boolean;
  ageVerified: boolean;
  lastActiveAt: string | null;
  profile: {
    displayName: string;
    bio: string;
    prompts: Array<{ question: string; answer: string }>;
    /** "Title by Artist", in order. */
    songs: string[];
    city: string;
    photos: Array<{ url: string; status: 'pending' | 'approved' | 'rejected' }>;
  } | null;
  matchCount: number;
  reportsAbout: ReportSummaryDto[];
  reportsMade: number;
  actions: Array<{ action: string; reason: string; createdAt: string; expiresAt: string | null; staffName: string | null }>;
  premium: AdminPremiumDto;
}

export interface AdminPremiumGrantDto {
  id: string;
  tier: PremiumTier;
  reason: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
  grantedBy: string | null;
}

export interface AdminPremiumDto {
  status: PremiumStatusDto;
  grants: AdminPremiumGrantDto[];
  subscriptions: Array<{
    store: PremiumStore;
    tier: PremiumTier;
    status: string;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    updatedAt: string;
  }>;
}

export interface AuditEntryDto {
  id: string;
  actorKind: 'user' | 'staff' | 'system';
  actorId: string | null;
  actorEmail: string | null;
  action: string;
  targetKind: string | null;
  targetId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AuditPageDto {
  entries: AuditEntryDto[];
  /** Pass as `before` for older entries; null when there are none. */
  nextBefore: string | null;
}

export interface StaffMemberDto {
  userId: string;
  email: string;
  displayName: string | null;
  role: 'moderator' | 'admin';
  twoStepSetUp: boolean;
  since: string;
}

/** What a person is notified about. `devices` counts their signed-in devices with notifications on. */
export interface NotificationSettingsDto {
  messages: boolean;
  matches: boolean;
  plans: boolean;
  /** Show who it's from and what it says (off by default). */
  previews: boolean;
  devices: number;
}

/** What the push services said to a test notification. */
export interface PushTestResultDto {
  sent: number;
  failed: number;
}

/** A support service shown when someone may be in crisis. */
export interface CrisisResourceDto {
  name: string;
  detail: string;
  /** A phone number to call (digits only). */
  call?: string;
  /** A number to text, with an optional message to start with. */
  text?: { to: string; body?: string };
  url?: string;
}

export interface CompanionSettingsDto {
  nickname: string;
  tone: CompanionTone;
  humour: number;
  memoryEnabled: boolean;
  createdAt: string;
}

export type CompanionFlag = 'crisis' | 'break_reminder' | 'refused';

export interface CompanionMessageDto {
  id: string;
  role: 'user' | 'assistant';
  /** Empty while a reply is being written or if it failed. */
  body: string;
  status: 'pending' | 'complete' | 'failed';
  flags: CompanionFlag[];
  createdAt: string;
}

export interface CompanionUsageDto {
  used: number;
  limit: number;
  left: number;
  /** When the daily allowance starts again. */
  resetsAt: string;
}

export interface CompanionStateDto {
  /** Null until the person has set it up (and confirmed it is an AI). */
  settings: CompanionSettingsDto | null;
  usage: CompanionUsageDto;
  /** Support services for the person's country, shown with replies flagged 'crisis' and in the chat menu. */
  resources: CrisisResourceDto[];
  /** Who runs the AI, for the disclosure. */
  provider: string;
}

export interface CompanionMessagesPageDto {
  messages: CompanionMessageDto[];
  hasMore: boolean;
}

export interface CompanionSendResultDto {
  message: CompanionMessageDto;
  /**
   * The reply being written; it arrives over the realtime connection (or by refetching). Null only
   * for a repeated send whose reply has since been cleared.
   */
  reply: CompanionMessageDto | null;
  usage: CompanionUsageDto;
}

export interface CompanionMemoryDto {
  id: string;
  text: string;
  source: 'ai' | 'you';
  createdAt: string;
  updatedAt: string;
}

// ---- Premium (M15) ----

export type PremiumStore = 'stripe' | 'app_store' | 'play_store';

/** The paid tiers, lowest first: UNDO+, and UNDUX above it. */
export const PREMIUM_TIERS = ['plus', 'undux'] as const;
export type PremiumTier = (typeof PREMIUM_TIERS)[number];
export const PREMIUM_TIER_NAMES: Record<PremiumTier, string> = { plus: 'UNDO+', undux: 'UNDUX' };

/** Whether someone has Premium right now, worked out by the server. */
export interface PremiumStatusDto {
  active: boolean;
  /** The highest tier the person has now; null without one. */
  tier: PremiumTier | null;
  /** Why: a paid subscription, or time given by the UNDO team. Null without Premium. */
  source: 'subscription' | 'staff_grant' | null;
  /** When the current paid period, or the given time, ends. */
  until: string | null;
  /** True when a subscription will renew at `until`; false once cancelled, and for given time. */
  renews: boolean;
  /** There is a web subscription that can be changed or cancelled in Stripe's billing page. */
  manageable: boolean;
  /** The last renewal payment failed; Stripe is retrying it. */
  problem: 'payment_failed' | null;
}

export interface PremiumPlanDto {
  priceId: string;
  /** Which tier this price buys, from the `undo_tier` label on its Stripe product. */
  tier: PremiumTier;
  /** The product's name in Stripe. */
  name: string;
  /** In the currency's smallest unit (pence for GBP), exactly as Stripe charges it. */
  amountMinor: number;
  /** ISO 4217, upper case. */
  currency: string;
  /** The amount formatted for display, for example "£19.99". */
  priceLabel: string;
  interval: 'day' | 'week' | 'month' | 'year';
  intervalCount: number;
  /** True only when Stripe says the price includes tax (VAT). */
  taxIncluded: boolean;
}

export interface PremiumBenefitDto {
  id: 'extra_spins' | 'wider_range' | 'see_likes' | 'undo_pass' | 'unlimited_spins' | 'full_range';
  title: string;
  detail: string;
}

export interface PremiumStateDto {
  /** Premium can be bought here: payments are set up and at least one plan could be loaded. */
  available: boolean;
  /** Why it can't be bought right now, when payments are set up but the plans couldn't be loaded. */
  unavailableReason: string | null;
  status: PremiumStatusDto;
  plans: PremiumPlanDto[];
  /** Each tier, lowest first, with only what it really changes on this deployment. */
  tiers: PremiumTierDto[];
  /** Renewal, cancellation and what Premium does not do, shown before buying. */
  terms: string[];
}

export interface PremiumTierDto {
  tier: PremiumTier;
  name: string;
  benefits: PremiumBenefitDto[];
}

/** Where to send the person next (Stripe Checkout, or Stripe's billing page). */
export interface PremiumRedirectDto {
  url: string;
}

/** After returning from Stripe Checkout: how the checkout ended, and Premium as it now stands. */
export interface PremiumCheckoutSyncDto {
  checkout: 'open' | 'complete' | 'expired' | null;
  status: PremiumStatusDto;
}
