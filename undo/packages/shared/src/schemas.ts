import { z } from 'zod';
import { MAXIMUM_AGE, MINIMUM_AGE, parseIsoDate } from './age';
import { COUNTRY_CODES, LANGUAGE_CODES } from './geo-data';
import { INTEREST_SLUGS } from './interests';
import { ETHNIC_GROUPS, MAX_OWN_ETHNIC_GROUPS, SENSITIVE_CONSENT_VERSION, SKIN_TONES } from './sensitive';

// ---------------------------------------------------------------------------
// Closed sets (stored as Postgres enums or checked text; never rename values)
// ---------------------------------------------------------------------------

export const GENDERS = ['woman', 'man', 'nonbinary'] as const;
export type Gender = (typeof GENDERS)[number];
export const GENDER_LABELS: Record<Gender, string> = {
  woman: 'Woman',
  man: 'Man',
  nonbinary: 'Non-binary',
};
export const GENDER_PLURAL_LABELS: Record<Gender, string> = {
  woman: 'Women',
  man: 'Men',
  nonbinary: 'Non-binary people',
};

/** What someone is here for: any of these, at least one. Two people must share one to be shown to each other. */
export const INTENT_TAGS = ['relationship', 'casual', 'friends'] as const;
export type IntentTag = (typeof INTENT_TAGS)[number];
export const INTENT_TAG_LABELS: Record<IntentTag, string> = {
  relationship: 'Relationship',
  casual: 'Casual',
  friends: 'Friends',
};
export const INTENT_TAG_DETAILS: Record<IntentTag, string> = {
  relationship: 'Looking for a relationship',
  casual: 'Up for something casual',
  friends: 'Looking for friends',
};
/** Tags in the usual order, without repeats. */
export function sortIntents(tags: readonly string[]): IntentTag[] {
  return INTENT_TAGS.filter((t) => tags.includes(t));
}

/**
 * Profile prompts: a member answers up to three of these. Ids are stored, so this list only grows:
 * to stop offering a prompt, mark it `retired` (saved answers to it stop being shown) rather than
 * deleting or rewording it.
 */
export const PROFILE_PROMPTS: ReadonlyArray<{ id: string; text: string; retired?: boolean }> = [
  { id: 'perfect_sunday', text: 'My idea of a perfect Sunday' },
  { id: 'talk_for_hours', text: 'I could talk for hours about' },
  { id: 'green_flag', text: 'A green flag I look for' },
  { id: 'small_win', text: 'A small win from this week' },
  { id: 'easy_first_date', text: 'An easy first date with me' },
  { id: 'opinion_defend', text: 'An opinion I’ll happily defend' },
  { id: 'learning_now', text: 'Something I’m learning right now' },
  { id: 'comfort_food', text: 'My go-to comfort food' },
  { id: 'place_changed_me', text: 'A place that changed how I see things' },
  { id: 'friends_describe', text: 'My friends would describe me as' },
  { id: 'this_weekend', text: 'This weekend you’ll find me' },
  { id: 'ask_me_about', text: 'Ask me about' },
  { id: 'last_laugh', text: 'The last thing that made me laugh out loud' },
  { id: 'get_along_if', text: 'We’ll get along if you' },
  { id: 'unexpected_skill', text: 'A skill nobody expects me to have' },
];
/** The prompts a member can choose from now. */
export const OFFERED_PROMPTS = PROFILE_PROMPTS.filter((p) => !p.retired);
export const MAX_PROFILE_PROMPTS = 3;
export const PROMPT_ANSWER_MAX = 200;
const OFFERED_QUESTIONS = new Map(OFFERED_PROMPTS.map((p) => [p.id, p.text]));
/** The question for a prompt id, or null when the id is unknown or retired. */
export function promptQuestion(id: string): string | null {
  return OFFERED_QUESTIONS.get(id) ?? null;
}

/**
 * Who can send you voice notes. On: matches can, once you've written to them. Voice First: a new
 * match can only send you a voice note (5 to 60 seconds) until you reply; then text and photos
 * unlock for them too. Off: nobody can.
 */
export const VOICE_SETTINGS = ['off', 'on', 'voice_first'] as const;
export type VoiceSetting = (typeof VOICE_SETTINGS)[number];
export const VOICE_SETTING_LABELS: Record<VoiceSetting, string> = {
  off: 'Off',
  on: 'On',
  voice_first: 'Voice First',
};
/** Shortest voice note a match can open with when you use Voice First. */
export const VOICE_FIRST_MIN_MS = 5_000;
/** Longest voice note anyone can send (Voice First openers included). */
export const VOICE_MAX_MS = 60_000;

export const REACTIONS = ['❤️', '😂', '😮', '😢', '👍', '🔥'] as const;
export type Reaction = (typeof REACTIONS)[number];

export const REPORT_CATEGORIES = [
  { id: 'underage', label: 'They might be under 18', priority: 1 },
  { id: 'csea', label: 'Child sexual abuse or exploitation', priority: 1 },
  { id: 'threats_violence', label: 'Threats or violence', priority: 2 },
  { id: 'self_harm', label: 'Self-harm or suicide', priority: 2 },
  { id: 'intimate_image_abuse', label: 'Sharing intimate images without consent', priority: 2 },
  { id: 'sexual_content', label: 'Nudity or sexual content', priority: 3 },
  { id: 'harassment', label: 'Harassment or bullying', priority: 3 },
  { id: 'hate', label: 'Hate or discrimination', priority: 3 },
  { id: 'scam_fraud', label: 'Scam, fraud or asking for money', priority: 3 },
  { id: 'fake_profile', label: 'Fake profile or impersonation', priority: 4 },
  { id: 'spam', label: 'Spam or advertising', priority: 4 },
  { id: 'other', label: 'Something else', priority: 4 },
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number]['id'];
export const REPORT_CATEGORY_IDS = REPORT_CATEGORIES.map((c) => c.id) as [ReportCategory, ...ReportCategory[]];
export function reportPriority(category: ReportCategory): number {
  return REPORT_CATEGORIES.find((c) => c.id === category)?.priority ?? 4;
}

export const MAX_PHOTOS = 6;
export const PASSWORD_MIN_LENGTH = 12;
export const AGE_CONFIRMATION_PHRASE = 'I am 18 or over';

// ---------------------------------------------------------------------------
// Reusable field schemas
// ---------------------------------------------------------------------------

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address').max(254));
const uuid = z.uuid();

function uniqueArray<T extends z.ZodType>(item: T, min: number, max: number, one: string, many: string) {
  const count = (n: number) => `${n} ${n === 1 ? one : many}`;
  return z
    .array(item)
    .min(min, `Choose at least ${count(min)}`)
    .max(max, `Choose at most ${count(max)}`)
    .refine((a) => new Set(a).size === a.length, `Each ${one} can only be chosen once`);
}

const NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M}' .-]*$/u;
export const LINK_PATTERN = /(https?:\/\/|www\.)/i;

export const dateOfBirthSchema = z
  .string()
  .refine((v) => parseIsoDate(v) !== null, 'Enter a valid date (YYYY-MM-DD)');

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export const RegisterInput = z.object({
  email,
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
    .max(128, 'Use at most 128 characters'),
  dateOfBirth: dateOfBirthSchema,
  acceptTerms: z.literal(true, 'You need to accept the Terms and Privacy Notice'),
});
export type RegisterInput = z.infer<typeof RegisterInput>;

export const LoginInput = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(128),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const VerifyCodeInput = z.object({
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

export const ForgotPasswordInput = z.object({ email });

export const ResetPasswordInput = z.object({
  email,
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
  newPassword: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
    .max(128),
});

export const DeleteAccountInput = z.object({
  password: z.string().min(1, 'Enter your password'),
});

export const DevelopmentAgeConfirmationInput = z.object({
  confirmation: z.literal(AGE_CONFIRMATION_PHRASE, `Type "${AGE_CONFIRMATION_PHRASE}" to continue`),
});

// ---------------------------------------------------------------------------
// Profile and settings
// ---------------------------------------------------------------------------

export const ProfileInput = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(1, 'Enter your name')
      .max(40, 'Keep your name under 40 characters')
      .regex(NAME_PATTERN, 'Use letters, spaces, hyphens and apostrophes only'),
    bio: z
      .string()
      .trim()
      .max(500, 'Keep your bio under 500 characters')
      .refine((v) => !LINK_PATTERN.test(v), 'Links are not allowed in your bio')
      .default(''),
    gender: z.enum(GENDERS),
    intents: uniqueArray(z.enum(INTENT_TAGS), 1, INTENT_TAGS.length, 'option', 'options'),
    /** Up to three prompts with answers, in the order shown. Left out: the saved prompts stay as they are. */
    prompts: z
      .array(
        z.object({
          promptId: z.string().refine((id) => promptQuestion(id) !== null, 'Choose a prompt from the list'),
          answer: z
            .string()
            .trim()
            .min(1, 'Write an answer, or remove this prompt')
            .max(PROMPT_ANSWER_MAX, `Keep each answer under ${PROMPT_ANSWER_MAX} characters`)
            .refine((v) => !LINK_PATTERN.test(v), 'Links are not allowed in answers'),
        }),
      )
      .max(MAX_PROFILE_PROMPTS, `Choose at most ${MAX_PROFILE_PROMPTS} prompts`)
      .refine((a) => new Set(a.map((x) => x.promptId)).size === a.length, 'Each prompt can only be used once')
      .optional(),
    languages: uniqueArray(
      z.string().refine((c) => LANGUAGE_CODES.has(c), 'Unknown language'),
      1,
      8,
      'language',
      'languages',
    ),
    interests: uniqueArray(
      z.string().refine((s) => INTEREST_SLUGS.has(s), 'Unknown interest'),
      3,
      10,
      'interest',
      'interests',
    ),
    countryCode: z.string().refine((c) => COUNTRY_CODES.has(c), 'Choose a country'),
    city: z.string().trim().min(1, 'Enter your town or city').max(80),
  });
export type ProfileInput = z.infer<typeof ProfileInput>;

export const LocationInput = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const PreferencesInput = z
  .object({
    seekGenders: uniqueArray(z.enum(GENDERS), 1, GENDERS.length, 'option', 'options'),
    ageMin: z.number().int().min(MINIMUM_AGE).max(MAXIMUM_AGE),
    ageMax: z.number().int().min(MINIMUM_AGE).max(MAXIMUM_AGE),
    maxDistanceKm: z.number().int().min(1).max(300),
    /** Only people who speak at least one of your languages. Left out = keep the saved value. */
    sharedLanguageOnly: z.boolean().optional(),
  })
  .refine((p) => p.ageMin <= p.ageMax, { path: ['ageMax'], message: 'Maximum age must be at least the minimum' });
export type PreferencesInput = z.infer<typeof PreferencesInput>;

export const PrivacyInput = z
  .object({
    showDistance: z.boolean(),
    readReceipts: z.boolean(),
    typingIndicators: z.boolean(),
    showActiveStatus: z.boolean(),
    showAsMutual: z.boolean(),
    allowIntros: z.boolean(),
    voiceMessages: z.enum(VOICE_SETTINGS),
  })
  .partial();
export type PrivacyInput = z.infer<typeof PrivacyInput>;

export const VisibilityInput = z.object({ visible: z.boolean() });

export const PhotoOrderInput = z.object({
  photoIds: uniqueArray(uuid, 1, MAX_PHOTOS, 'photo', 'photos'),
});

// ---------------------------------------------------------------------------
// Discovery, matching, messaging, safety
// ---------------------------------------------------------------------------

export const DISCOVERY_MODES = ['compatibility', 'random'] as const;
export type DiscoveryMode = (typeof DISCOVERY_MODES)[number];

export const DiscoveryQuery = z.object({
  mode: z.enum(DISCOVERY_MODES).default('compatibility'),
  limit: z.coerce.number().int().min(1).max(30).default(10),
});

/** Connect codes use letters and digits that cannot be confused (no 0/O or 1/I). */
export const CONNECT_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;
export function normalizeConnectCode(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]/g, '');
}
export function formatConnectCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}
export const ConnectInput = z.object({
  code: z
    .string()
    .max(40)
    .transform(normalizeConnectCode)
    .pipe(z.string().regex(CONNECT_CODE_PATTERN, 'Enter the 8-character code, like ABCD-EF23')),
});

export const WheelSpinInput = z.object({ mode: z.enum(DISCOVERY_MODES) });

const skinTone = z
  .number()
  .int('Choose a tone from 1 to 10')
  .min(1, 'Choose a tone from 1 to 10')
  .max(SKIN_TONES.length, 'Choose a tone from 1 to 10');

export const SensitiveConsentInput = z.object({
  version: z.literal(SENSITIVE_CONSENT_VERSION, 'This explanation has changed. Reload and read it again.'),
  agree: z.literal(true, 'Tick the box to agree, or choose Not now'),
});

/** What you share about yourself. Both empty = share nothing (the row is deleted). */
export const SensitiveAttributesInput = z.object({
  ethnicGroups: uniqueArray(z.enum(ETHNIC_GROUPS), 0, MAX_OWN_ETHNIC_GROUPS, 'group', 'groups'),
  skinTone: skinTone.nullable(),
});

/** Who you'd like to see. Empty lists = no preference. */
export const SensitivePreferencesInput = z.object({
  ethnicGroups: uniqueArray(z.enum(ETHNIC_GROUPS), 0, ETHNIC_GROUPS.length, 'group', 'groups'),
  skinTones: uniqueArray(skinTone, 0, SKIN_TONES.length, 'tone', 'tones'),
});

export const SwipeInput = z.object({
  targetId: uuid,
  action: z.enum(['like', 'pass']),
});

/** Photos are sent as multipart form data (field "photo"), with the client's id in the query. */
export const ImageMessageQuery = z.object({ clientId: uuid });
export const VoiceMessageQuery = ImageMessageQuery;

export const SendMessageInput = z.object({
  clientId: uuid,
  body: z.string().trim().min(1, 'Write a message').max(2000, 'Keep messages under 2,000 characters'),
});

export const MessagesQuery = z.object({
  before: z
    .string()
    .regex(/^\d+$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const ReactionInput = z.object({ emoji: z.enum(REACTIONS).nullable() });

// ---------------------------------------------------------------------------
// Planner Lite: plans between two matched people
// ---------------------------------------------------------------------------

/** Ideas a plan can hold, and how far ahead one can be. */
export const MAX_PLAN_IDEAS = 5;
export const MAX_PLAN_DAYS_AHEAD = 180;

export const PlanCreateInput = z.object({
  title: z.string().trim().min(1, 'Give the plan a name').max(80, 'Keep it under 80 characters'),
});

export const PlanIdeaInput = z.object({
  title: z.string().trim().min(1, 'Say what you’d do').max(80, 'Keep it under 80 characters'),
  place: z
    .string()
    .trim()
    .max(120, 'Keep the place under 120 characters')
    .transform((v) => v || null)
    .nullable()
    .optional(),
  startsAt: z.iso.datetime({ offset: true, message: 'Choose a day and time' }),
});
export type PlanIdeaInput = z.infer<typeof PlanIdeaInput>;

export const PlanVoteInput = z.object({ vote: z.enum(['yes', 'no']).nullable() });
export const PlanConfirmInput = z.object({ ideaId: uuid });

/** A browser's PushSubscription, as PushSubscription.toJSON() gives it. */
export const PushSubscriptionInput = z.object({
  endpoint: z.string().min(10).max(1024),
  keys: z.object({
    p256dh: z.string().min(80).max(100),
    auth: z.string().min(16).max(32),
  }),
});
export const PushUnsubscribeInput = z.object({ endpoint: z.string().min(10).max(1024) });

export const NotificationSettingsInput = z
  .object({
    messages: z.boolean().optional(),
    matches: z.boolean().optional(),
    plans: z.boolean().optional(),
    previews: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to change');

// ---------------------------------------------------------------------------
// AI Best Friend
// ---------------------------------------------------------------------------

export const COMPANION_TONES = ['playful', 'balanced', 'calm', 'direct'] as const;
export type CompanionTone = (typeof COMPANION_TONES)[number];
export const COMPANION_TONE_LABELS: Record<CompanionTone, string> = {
  playful: 'Playful',
  balanced: 'Balanced',
  calm: 'Calm',
  direct: 'Direct',
};
export const COMPANION_TONE_DESCRIPTIONS: Record<CompanionTone, string> = {
  playful: 'Light, teasing and upbeat.',
  balanced: 'Warm, easy-going and honest.',
  calm: 'Gentle, patient and steady.',
  direct: 'Straight to the point, with honest opinions.',
};
/** Things AI Best Friend can remember about a person, at most. */
export const MAX_COMPANION_MEMORIES = 40;

export const CompanionSettingsInput = z.object({
  nickname: z.string().trim().min(1, 'Give it a name').max(30, 'Keep the name under 30 characters'),
  tone: z.enum(COMPANION_TONES),
  /** 0 is serious, 5 is as funny as it gets. */
  humour: z.number().int().min(0).max(5),
  memoryEnabled: z.boolean(),
  /** Required the first time: the person confirms they understand it is an AI, not a person. */
  understood: z.literal(true).optional(),
});
export type CompanionSettingsInput = z.infer<typeof CompanionSettingsInput>;

export const CompanionMessageInput = z.object({
  clientId: uuid,
  body: z.string().trim().min(1, 'Write a message').max(2000, 'Keep messages under 2,000 characters'),
});

export const CompanionMessagesQuery = z.object({
  /** A message id: the page holds messages older than this one. */
  before: uuid.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const CompanionMemoryInput = z.object({
  text: z.string().trim().min(1, 'Write something to remember').max(200, 'Keep it under 200 characters'),
});

export const ReadInput = z.object({ upToMessageId: z.string().regex(/^\d+$/) });

export const BlockInput = z.object({ userId: uuid });

export const ReportInput = z.object({
  userId: uuid,
  category: z.enum(REPORT_CATEGORY_IDS),
  context: z.enum(['profile', 'conversation', 'other']),
  details: z.string().trim().max(2000).default(''),
  alsoBlock: z.boolean().default(true),
});
export type ReportInput = z.infer<typeof ReportInput>;

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

export const ResolveReportInput = z
  .object({
    action: z.enum(['dismiss', 'warn', 'suspend', 'ban']),
    reason: z.string().trim().min(3, 'Give a reason').max(1000),
    suspendDays: z.number().int().min(1).max(365).optional(),
  })
  .refine((v) => v.action !== 'suspend' || v.suspendDays !== undefined, {
    path: ['suspendDays'],
    message: 'Choose how many days to suspend for',
  });

export const PhotoDecisionInput = z
  .object({
    decision: z.enum(['approve', 'reject']),
    reason: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.decision === 'approve' || (v.reason !== undefined && v.reason.length >= 3), {
    path: ['reason'],
    message: 'Give a reason for rejecting the photo',
  });

export const UserActionInput = z.object({
  reason: z.string().trim().min(3).max(1000),
});

// ---- Moderation console (Phase 2) ----

export const STAFF_ROLES = ['moderator', 'admin'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

/** Warn, suspend or ban an account directly (not through a report). */
export const AccountActionInput = z
  .object({
    action: z.enum(['warn', 'suspend', 'ban']),
    reason: z.string().trim().min(3, 'Give a reason').max(1000),
    suspendDays: z.number().int().min(1).max(365).optional(),
  })
  .refine((v) => v.action !== 'suspend' || v.suspendDays !== undefined, {
    path: ['suspendDays'],
    message: 'Choose how many days to suspend for',
  });

export const StaffGrantInput = z.object({
  email: z.string().trim().toLowerCase().email('Enter the email address of an existing account'),
  role: z.enum(STAFF_ROLES),
});

export const StaffRoleInput = z.object({ role: z.enum(STAFF_ROLES) });

export const StaffTwoStepSetupInput = z.object({ password: z.string().min(1, 'Enter your password').max(200) });

export const StaffTwoStepCodeInput = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code from your authenticator app'),
});

export const StaffTwoStepVerifyInput = z
  .object({
    code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code from your authenticator app').optional(),
    recoveryCode: z.string().trim().min(10, 'Enter a recovery code').max(20).optional(),
  })
  .refine((v) => (v.code === undefined) !== (v.recoveryCode === undefined), {
    path: ['code'],
    message: 'Enter a code from your authenticator app, or a recovery code',
  });

// ---- Premium (M15) ----

/** Start buying Premium on the web: one of the plans GET /v1/premium offers. */
export const PremiumCheckoutInput = z.object({
  priceId: z.string().trim().regex(/^price_[A-Za-z0-9]+$/, 'Choose a plan'),
});

/** After Stripe Checkout sends the person back: the session id from the return address. */
export const PremiumCheckoutSyncInput = z.object({
  sessionId: z.string().trim().regex(/^cs_(test|live)_[A-Za-z0-9]+$/, 'Unknown checkout'),
});

/** An admin gives someone Premium for a number of days (for example to test it, or to make up for a problem). */
export const PremiumGrantInput = z.object({
  tier: z.enum(['plus', 'undux']).default('plus'),
  days: z.number().int().min(1, 'At least 1 day').max(366, 'At most 366 days'),
  reason: z.string().trim().min(3, 'Give a reason').max(500),
});
