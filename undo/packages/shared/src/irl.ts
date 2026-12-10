import { z } from 'zod';
import { LINK_PATTERN } from './schemas';
import type { PersonCardDto } from './dto';

/**
 * Meeting in person: Matchmaker (a friend introduces two of their connections), Blind Date, Right
 * Now and IRL (events and group plans), with the safety tools for meeting (a trusted contact, a
 * safety link and a check-in timer). Venues are suggestions from OpenStreetMap; nothing is booked.
 */

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

/** Where a match came from. */
export const MATCH_ORIGINS = ['swipe', 'matchmaker', 'blind_date', 'right_now'] as const;
export type MatchOrigin = (typeof MATCH_ORIGINS)[number];

/** What a blind date is for (the venue suggested follows it). */
export const MEET_VIBES = ['coffee', 'drinks', 'food', 'culture', 'walk'] as const;
export type MeetVibe = (typeof MEET_VIBES)[number];
export const MEET_VIBE_LABELS: Record<MeetVibe, string> = {
  coffee: 'Coffee',
  drinks: 'Drinks',
  food: 'Food',
  culture: 'Museum or gallery',
  walk: 'A walk',
};

/** What someone is free for, Right Now. Casual is only for people with the Casual tag. */
export const RIGHT_NOW_INTENTS = ['coffee', 'food', 'drinks', 'walk', 'casual'] as const;
export type RightNowIntent = (typeof RIGHT_NOW_INTENTS)[number];
export const RIGHT_NOW_INTENT_LABELS: Record<RightNowIntent, string> = {
  coffee: 'Coffee',
  food: 'Food',
  drinks: 'Drinks',
  walk: 'A walk',
  casual: 'Casual',
};
export const RIGHT_NOW_MIN_HOURS = 1;
export const RIGHT_NOW_MAX_HOURS = 4;

/** A place picked by searching for it (OpenStreetMap), or null for "near me" (your profile location). */
export const PlaceInput = z.object({
  label: z.string().trim().min(1, 'Choose an area').max(80, 'Use at most 80 characters'),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type PlaceInput = z.infer<typeof PlaceInput>;

/** GET /v1/places?q= — searched only when the person taps Search (never as they type). */
export const PlaceSearchQuery = z.object({
  q: z.string().trim().min(2, 'Type at least 2 characters').max(100, 'Use at most 100 characters'),
});

export interface PlaceDto {
  label: string;
  lat: number;
  lng: number;
}

export interface PlaceSearchDto {
  places: PlaceDto[];
  /** Shown under the results, as OpenStreetMap's licence requires. */
  attribution: string;
}

/** A public place suggested for meeting, from OpenStreetMap. */
export interface VenueDto {
  name: string;
  /** "Café", "Bar", "Park"… */
  kind: string;
  lat: number;
  lng: number;
  /** Street address when OpenStreetMap has one. */
  address: string | null;
  /** The place on openstreetmap.org. */
  mapUrl: string;
}

export const OSM_ATTRIBUTION = '© OpenStreetMap contributors (ODbL)';
export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

function plainText(max: number, what: string) {
  return z
    .string()
    .trim()
    .min(1, 'Write something first')
    .max(max, `Use at most ${max} characters`)
    .refine((v) => !LINK_PATTERN.test(v), `Links are not allowed in ${what}`);
}

// ---------------------------------------------------------------------------
// Matchmaker
// ---------------------------------------------------------------------------

export const INTRO_NOTE_MAX = 300;
/** Days an intro waits for both answers (less for a blind date, which must be answered in time). */
export const INTRO_DAYS = 7;

export const IntroInput = z
  .object({
    userA: z.uuid(),
    userB: z.uuid(),
    note: plainText(INTRO_NOTE_MAX, 'the note'),
    /** Set it up as a blind date: when, the vibe and the area. */
    blind: z
      .object({
        startsAt: z.iso.datetime({ offset: true }),
        vibe: z.enum(MEET_VIBES),
        area: PlaceInput,
      })
      .nullable()
      .optional(),
  })
  .refine((v) => v.userA !== v.userB, { path: ['userB'], message: 'Choose two different people' });
export type IntroInput = z.infer<typeof IntroInput>;

export const IntroAnswerInput = z.object({ answer: z.enum(['accept', 'decline']) });

export interface MiniPersonDto {
  userId: string;
  displayName: string;
  thumbUrl: string | null;
}

export interface BlindPlanDto {
  startsAt: string;
  vibe: MeetVibe;
  area: string;
}

/**
 * An intro as one person sees it. A decline is never shown: to the other person and the friend,
 * an intro someone declined looks the same as one still waiting, until it runs out.
 */
export interface IntroDto {
  id: string;
  note: string;
  blind: BlindPlanDto | null;
  createdAt: string;
  expiresAt: string;
  /** waiting_for_you: answer it. waiting: you said yes (or you made it), the others haven't all yet. */
  state: 'waiting_for_you' | 'waiting' | 'matched' | 'ended';
  /** For the two people introduced. */
  matchmaker: MiniPersonDto | null;
  /** For the two people introduced: the person you'd meet (no photos for a blind date). */
  other: PersonCardDto | null;
  /** Once matched, for the two people introduced. */
  conversationId: string | null;
  /** For the friend who made it: the two people. */
  people: MiniPersonDto[] | null;
}

export interface IntrosDto {
  /** Intros to you that are waiting for your answer, or matched in the last week. */
  received: IntroDto[];
  /** Intros you made. */
  sent: IntroDto[];
  /** Whether friends can introduce you (Privacy settings). */
  allowIntros: boolean;
}

// ---------------------------------------------------------------------------
// Blind Date
// ---------------------------------------------------------------------------

/** How far ahead a blind date window can be. */
export const BLIND_MAX_DAYS_AHEAD = 14;
/** The shortest window, and the time two windows must share. */
export const BLIND_MIN_OVERLAP_HOURS = 1;
/** The longest window. */
export const BLIND_MAX_WINDOW_DAYS = 7;
/** Two areas this close (km) can be matched. */
export const BLIND_MAX_AREA_KM = 10;
/** Reveal opens this long after the date starts. */
export const BLIND_REVEAL_AFTER_MINUTES = 60;

export const BlindPoolInput = z
  .object({
    windowStart: z.iso.datetime({ offset: true }),
    windowEnd: z.iso.datetime({ offset: true }),
    vibe: z.enum(MEET_VIBES),
    /** null: near me (your profile location). */
    area: PlaceInput.nullable(),
  })
  .refine((v) => Date.parse(v.windowEnd) - Date.parse(v.windowStart) >= BLIND_MIN_OVERLAP_HOURS * 3_600_000, {
    path: ['windowEnd'],
    message: `Give at least ${BLIND_MIN_OVERLAP_HOURS} hour`,
  })
  .refine((v) => Date.parse(v.windowEnd) - Date.parse(v.windowStart) <= BLIND_MAX_WINDOW_DAYS * 86_400_000, {
    path: ['windowEnd'],
    message: `Keep it within ${BLIND_MAX_WINDOW_DAYS} days`,
  });
export type BlindPoolInput = z.infer<typeof BlindPoolInput>;

export interface BlindPoolEntryDto {
  windowStart: string;
  windowEnd: string;
  vibe: MeetVibe;
  area: string;
}

export interface BlindDateStateDto {
  /** Blind Date is for verified people only. */
  verified: boolean;
  /** Waiting in the pool. */
  entry: BlindPoolEntryDto | null;
  /** Blind dates still to happen or not yet revealed. */
  dates: Array<{ conversationId: string; startsAt: string; vibe: MeetVibe; area: string; otherName: string; revealed: boolean }>;
}

export interface BlindJoinResultDto {
  /** Matched straight away, or waiting in the pool. */
  matched: boolean;
  conversationId: string | null;
  state: BlindDateStateDto;
}

// ---------------------------------------------------------------------------
// Meetups (a blind date or a Right Now meet), shown in the chat
// ---------------------------------------------------------------------------

export interface MeetupDto {
  id: string;
  kind: 'blind_date' | 'right_now';
  startsAt: string;
  vibe: MeetVibe | RightNowIntent;
  area: string;
  venue: VenueDto | null;
  /** pending: still looking for a venue. none: no suitable public place was found nearby. */
  venueStatus: 'pending' | 'found' | 'none';
  /** The friend who introduced them, for a blind date from an intro. */
  introducedBy: string | null;
  /** Blind dates only. */
  reveal: {
    /** When revealing opens (after the date). */
    opensAt: string;
    open: boolean;
    /** You tapped reveal. */
    mine: boolean;
    /** You both did: photos show. */
    revealed: boolean;
  } | null;
  /** Your safety link for this meetup, if you shared one. */
  checkIn: CheckInDto | null;
  /** Emergency number for the country of your profile, or null when not known. */
  emergencyNumber: string | null;
}

// ---------------------------------------------------------------------------
// Right Now
// ---------------------------------------------------------------------------

/** How close (km) someone must be to show up, within both people's own distance limits. */
export const RIGHT_NOW_RADIUS_KM = 10;

export const RightNowInput = z.object({
  intent: z.enum(RIGHT_NOW_INTENTS),
  hours: z.number().int().min(RIGHT_NOW_MIN_HOURS).max(RIGHT_NOW_MAX_HOURS),
  /** Your location now; snapped to about 1 km before it is stored. Left out: your profile location. */
  location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable().optional(),
});
export type RightNowInput = z.infer<typeof RightNowInput>;

export const RightNowRequestInput = z.object({ userId: z.uuid() });
export const RightNowAnswerInput = z.object({ answer: z.enum(['accept', 'decline']) });

export interface RightNowPersonDto extends PersonCardDto {
  /** You asked them to meet; waiting for their answer (a decline is never shown). */
  requested: boolean;
  /** When they stop being available. */
  endsAt: string;
}

export interface RightNowRequestDto {
  from: PersonCardDto;
  intent: RightNowIntent;
  expiresAt: string;
}

export interface RightNowStateDto {
  /** Right Now is for verified people only. */
  verified: boolean;
  /** Casual can only be chosen by people with the Casual tag. */
  casualAllowed: boolean;
  /** Has a profile location (or can send one). */
  mine: { intent: RightNowIntent; endsAt: string } | null;
  /** Nearby people available for the same thing (only while you're available). */
  people: RightNowPersonDto[];
  /** People who asked to meet you. */
  incoming: RightNowRequestDto[];
}

export interface RightNowMatchResultDto {
  matched: boolean;
  conversationId: string | null;
}

// ---------------------------------------------------------------------------
// Safety: trusted contact, safety link, check-in timer
// ---------------------------------------------------------------------------

export const TrustedContactInput = z.object({
  name: z.string().trim().min(1, 'Enter their name').max(60, 'Use at most 60 characters'),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address').max(254)),
});
export type TrustedContactInput = z.infer<typeof TrustedContactInput>;

export interface TrustedContactDto {
  name: string;
  email: string;
}

/** Check in at least this long from now, and at most this long. */
export const CHECK_IN_MIN_MINUTES = 15;
export const CHECK_IN_MAX_HOURS = 12;

export const ShareMeetupInput = z.object({
  /** When you'll check in; if you don't, your contact is emailed. */
  checkInAt: z.iso.datetime({ offset: true }),
  /** Your time zone (IANA, from the device), so the email shows times as you see them. */
  timeZone: z.string().max(64).optional(),
});

export const ExtendCheckInInput = z.object({ minutes: z.union([z.literal(30), z.literal(60), z.literal(120)]) });

export interface CheckInDto {
  id: string;
  contactName: string;
  checkInAt: string;
  /** active: the timer is running. ok: you checked in. alerted: your contact was emailed. stopped: ended. */
  status: 'active' | 'ok' | 'alerted' | 'stopped';
  checkOnMeAt: string | null;
}

export interface SafetyDto {
  contact: TrustedContactDto | null;
  /** Running or recent check-ins (last 2 days). */
  checkIns: Array<CheckInDto & { title: string }>;
}

// ---------------------------------------------------------------------------
// IRL: events
// ---------------------------------------------------------------------------

export const EVENT_SCOPES = ['near', 'wide'] as const;
export type EventScope = (typeof EVENT_SCOPES)[number];
/** Search radius (km): near you, or including nearby cities. */
export const EVENT_RADIUS_KM: Record<EventScope, number> = { near: 25, wide: 80 };

export const EventsQuery = z.object({ scope: z.enum(EVENT_SCOPES).default('near') });
export const GoingInput = z.object({
  going: z.boolean(),
  /** Show me to others who are going (and who show themselves). */
  visible: z.boolean().default(false),
});

export interface EventDto {
  /** "ticketmaster:<id>" */
  id: string;
  provider: 'ticketmaster';
  name: string;
  /** The event's page, for tickets. */
  url: string;
  imageUrl: string | null;
  /** Local date (YYYY-MM-DD) and time (HH:MM) at the venue. */
  localDate: string;
  localTime: string | null;
  venue: string | null;
  city: string | null;
  distanceKm: number | null;
  genre: string | null;
  /** People going who show themselves (only counted for you if you show yourself too). */
  goingCount: number;
  mine: { going: boolean; visible: boolean };
}

export interface EventsDto {
  /** False when no event listings are connected on this copy. */
  available: boolean;
  /** Why there are none: no location, or listings not connected. */
  notice: string | null;
  events: EventDto[];
  attribution: string;
}

export interface WhosGoingDto {
  /** Only shown when you're going and showing yourself. */
  visibleToYou: boolean;
  people: Array<PersonCardDto & { canLike: boolean }>;
}

// ---------------------------------------------------------------------------
// IRL: group plans
// ---------------------------------------------------------------------------

export const GROUP_PLAN_VIBES = ['chill', 'party', 'drinks', 'food', 'music', 'active', 'culture'] as const;
export type GroupPlanVibe = (typeof GROUP_PLAN_VIBES)[number];
export const GROUP_PLAN_VIBE_LABELS: Record<GroupPlanVibe, string> = {
  chill: 'Chill',
  party: 'Party',
  drinks: 'Drinks',
  food: 'Food',
  music: 'Music',
  active: 'Active',
  culture: 'Culture',
};

/** Who a plan is for: making friends, dating, or both. */
export const GROUP_PLAN_AUDIENCES = ['friends', 'dating', 'both'] as const;
export type GroupPlanAudience = (typeof GROUP_PLAN_AUDIENCES)[number];
export const GROUP_PLAN_AUDIENCE_LABELS: Record<GroupPlanAudience, string> = {
  friends: 'Friends',
  dating: 'Dating',
  both: 'Both',
};

/** Plans are listed this far around you (km). */
export const GROUP_PLAN_RADIUS_KM = 50;
export const GROUP_PLAN_MAX_DAYS_AHEAD = 60;

export const GroupPlanInput = z.object({
  title: plainText(80, 'the title').refine((v) => v.length >= 3, 'Use at least 3 characters'),
  startsAt: z.iso.datetime({ offset: true }),
  /** null: near me (your profile location). */
  area: PlaceInput.nullable(),
  /** Only shown to people the host approves. */
  address: plainText(200, 'the address').refine((v) => v.length >= 3, 'Use at least 3 characters'),
  /** Everyone, including the host. */
  cap: z.number().int().min(2).max(30),
  vibe: z.enum(GROUP_PLAN_VIBES),
  audience: z.enum(GROUP_PLAN_AUDIENCES),
});
export type GroupPlanInput = z.infer<typeof GroupPlanInput>;

export const JoinPlanInput = z.object({
  note: z
    .string()
    .trim()
    .max(140, 'Use at most 140 characters')
    .refine((v) => !LINK_PATTERN.test(v), 'Links are not allowed')
    .optional(),
});
export const DecideJoinInput = z.object({ userId: z.uuid(), approve: z.boolean() });
export const RemoveMemberInput = z.object({ userId: z.uuid() });
export const GroupMessageInput = z.object({ body: z.string().trim().min(1, 'Write something first').max(1000, 'Use at most 1000 characters') });
export const GroupMessagesQuery = z.object({
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type GroupPlanStatus = 'host' | 'requested' | 'approved' | 'declined' | 'left' | 'removed';

export interface GroupPlanSummaryDto {
  id: string;
  title: string;
  startsAt: string;
  area: string;
  distanceKm: number | null;
  cap: number;
  /** Approved people, including the host. */
  going: number;
  vibe: GroupPlanVibe;
  audience: GroupPlanAudience;
  host: MiniPersonDto;
  myStatus: GroupPlanStatus | null;
  cancelled: boolean;
  /** Unread group chat messages (host and approved people). */
  unread: number;
}

export interface GroupPlanDto extends GroupPlanSummaryDto {
  /** Only for the host and approved people. */
  address: string | null;
  /** Only for the host and approved people. */
  members: Array<MiniPersonDto & { host: boolean }>;
  /** Only for the host: people asking to join. */
  requests: Array<MiniPersonDto & { age: number; note: string | null; requestedAt: string }>;
}

export interface GroupPlansDto {
  /** Near you, upcoming, that you can join. */
  nearby: GroupPlanSummaryDto[];
  /** You host, asked to join, or are going. */
  mine: GroupPlanSummaryDto[];
  /** Needs a profile location or a city to list plans near you. */
  notice: string | null;
}

export interface GroupMessageDto {
  id: string;
  planId: string;
  senderId: string | null;
  senderName: string;
  body: string;
  hasLink: boolean;
  createdAt: string;
}

export interface GroupMessagesPageDto {
  messages: GroupMessageDto[];
  hasMore: boolean;
}
