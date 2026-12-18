export type ID = string;

export type StudyLevel = 'Foundation' | 'Undergraduate' | 'Postgraduate taught' | 'Postgraduate research';

export interface Profile {
  name: string;
  university: string;
  course: string;
  year: string;
  level: StudyLevel;
  onboarded: boolean;
  photo?: ProfilePhoto;
  /** Who can see your photo. Everyone else sees your initials. */
  photoVisibility?: 'friends' | 'everyone';
}

/** A small square JPEG. 'checked' photos passed the safety check; 'waiting' ones are shown only to you. */
export interface ProfilePhoto {
  uri: string;
  status: 'checked' | 'waiting';
  at: number;
}

export type ReportReason = 'photo' | 'hate' | 'sexual' | 'violence' | 'harassment' | 'fake' | 'spam' | 'other';
export interface Report {
  personId: ID;
  reason: ReportReason;
  at: number;
}

export interface Module {
  id: ID;
  code: string;
  name: string;
  color: string;
}

export type SessionKind = 'Lecture' | 'Seminar' | 'Lab' | 'Tutorial' | 'Workshop' | 'Other';

/** A timetabled class. Either repeats weekly on `day` or happens once on `date`. */
export interface ClassSession {
  id: ID;
  moduleId: ID;
  title: string;
  kind: SessionKind;
  day?: number; // 0 = Monday
  date?: string; // ISO date for one-off sessions
  start: string; // HH:MM
  end: string; // HH:MM
  room: string;
  source: 'manual' | 'calendar';
}

export interface Milestone {
  id: ID;
  title: string;
  due?: string;
  done: boolean;
}

export type AssignmentKind = 'Essay' | 'Report' | 'Lab report' | 'Problem set' | 'Presentation' | 'Project' | 'Dissertation' | 'Portfolio';

export interface Assignment {
  id: ID;
  moduleId: ID;
  title: string;
  kind: AssignmentKind;
  due: string; // ISO
  weight: number; // % of module
  wordCount?: number;
  brief: string;
  milestones: Milestone[];
  draft: string;
  submitted: boolean;
}

export interface LectureSummary {
  overview: string;
  keyPoints: string[];
  important: string[];
  terms: { term: string; definition: string }[];
  /** Key topics (AI summaries only). */
  topics?: string[];
  generatedBy: 'cloud' | 'device';
}
/** A stretch of a transcript and when it was said, in seconds from the start of the recording. */
export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface Lecture {
  id: ID;
  moduleId: ID;
  title: string;
  date: string;
  durationSec: number;
  audioUri?: string;
  transcript: string;
  /** Timestamps for the transcript, when UniCircle AI transcribed the recording. */
  segments?: TranscriptSegment[];
  summary?: LectureSummary;
  highlights: string[]; // sentences the student starred
}

export interface Flashcard {
  id: ID;
  front: string;
  back: string;
  box: number; // Leitner box 0-4
  due: string;
}

export interface Deck {
  id: ID;
  moduleId: ID;
  title: string;
  lectureId?: ID;
  cards: Flashcard[];
  /** When a card in this deck was last reviewed. */
  reviewedAt?: string;
}

export interface QuizQuestion {
  id: ID;
  prompt: string;
  options: string[];
  answer: number;
  explanation: string;
}

export interface Quiz {
  id: ID;
  moduleId: ID;
  title: string;
  lectureId?: ID;
  questions: QuizQuestion[];
  attempts: { date: string; score: number; total: number }[];
}

export interface ExamTopic {
  id: ID;
  name: string;
  confidence: number; // 0-3
}

export interface RevisionTask {
  id: ID;
  date: string;
  topicId: ID;
  task: string;
  done: boolean;
}

export interface Exam {
  id: ID;
  moduleId: ID;
  title: string;
  date: string;
  room: string;
  format: string;
  topics: ExamTopic[];
  plan: RevisionTask[];
}

export interface ChatMessage {
  id: ID;
  role: 'user' | 'assistant';
  text: string;
  at: string;
  sources?: string[];
  /** The passages of your notes an AI answer used. */
  quotes?: { title: string; quote: string }[];
}

// Social
export interface Person {
  id: ID;
  name: string;
  course: string;
  year: string;
  color: string;
  status?: string;
  /** Their friends. Friendships are mutual: there are no followers. Used to show friends you share. */
  friendIds?: ID[];
  photo?: string;
  university?: string;
  /** Has UniCircle open right now. */
  online?: boolean;
  /** Confirmed their university with their university email. */
  verified?: boolean;
  /** Suspended from UniCircle. Only the admin is told. */
  suspended?: boolean;
}

export interface DirectMessage {
  id: ID;
  fromId: ID; // 'me' for the user
  text: string;
  at: string;
  /** Set on your own messages until the server confirms them. */
  clientId?: string;
  pending?: boolean;
  failed?: boolean;
  /** Why it failed, in plain words. */
  error?: string;
}

export interface Thread {
  id: ID;
  title?: string;
  participantIds: ID[];
  messages: DirectMessage[];
  unread: number;
}

// Campus
/** The campus shown on the Campus map when the student picked one, or we looked theirs up. */
export interface SavedCampus {
  university: string;
  name: string;
  detail?: string;
  box: [number, number, number, number];
  pin: [number, number];
}

// Flatmates
export type Sleep = 'Early bird' | 'Night owl' | 'Flexible';
export type Vibe = 'Quiet' | 'Balanced' | 'Social';
export type Guests = 'Rarely' | 'Sometimes' | 'Often';

export interface Lifestyle {
  sleep: Sleep;
  vibe: Vibe;
  tidiness: 1 | 2 | 3; // relaxed, tidy, very tidy
  guests: Guests;
  smoker: boolean;
  pets: boolean;
}

/**
 * Someone looking for flatmates. `room`: they have a room to fill (rent fixed).
 * `seeking`: they need a room or want to form a group and find a house together.
 */
export interface FlatmateListing {
  id: ID;
  personId: ID;
  kind: 'room' | 'seeking';
  budgetMin: number; // £ per week
  budgetMax: number;
  billsIncluded?: boolean;
  areas: string[];
  moveIn: string; // ISO date
  tenancyMonths: number;
  rooms?: number; // rooms available (kind = room)
  housemates?: number; // people already living there (kind = room)
  lifestyle: Lifestyle;
  bio: string;
  tags: string[];
  verified: boolean;
  postedAt: string;
}

/** The student's own flatmate profile. Only shown to others when `visible`. */
export type MyFlatmateProfile = Omit<FlatmateListing, 'id' | 'personId' | 'verified' | 'postedAt'> & { visible: boolean; updatedAt: string };

// Money
export type Freq = 'week' | 'month' | 'term' | 'year';

/** One regular amount in or out, e.g. "Rent, £150 a week" or "Student Finance, £3,200 a term". */
export interface MoneyLine {
  id: ID;
  kind: 'income' | 'cost';
  label: string;
  icon: string;
  amount: number;
  freq: Freq;
}

export type SpendCategory = 'Food shop' | 'Eating out' | 'Takeaway' | 'Coffee & snacks' | 'Going out' | 'Travel' | 'Shopping' | 'Other';

/** Something bought, counted against this week's budget. */
export interface Spend {
  id: ID;
  amount: number;
  category: SpendCategory;
  note?: string;
  at: string;
}

/** Money put into (or, when negative, taken out of) the savings pot. */
export interface SaveEntry {
  id: ID;
  amount: number;
  at: string;
}

/** Where the student normally lives: it decides which Student Finance service they use. */
export type HomeNation = 'England' | 'Wales' | 'Scotland' | 'Northern Ireland';

export interface Money {
  /** Money in and fixed costs, used when the weekly budget is worked out rather than typed. */
  lines: MoneyLine[];
  /** Old monthly saving from the first version of the budget. New budgets leave it at 0. */
  saveMonthly: number;
  spends: Spend[];
  /** A weekly budget typed in directly. When unset it is worked out from `lines`. */
  weekly?: number;
  saves?: SaveEntry[];
  goal?: { name: string; amount: number };
  home?: HomeNation;
  /** Monday (YYYY-MM-DD) of the last week whose leftover money we offered to save. */
  sweptWeek?: string;
}

/** Something the student asked to be reminded about. `due` is a day, or a day and time when `timed`. */
export interface Reminder {
  id: ID;
  text: string;
  due?: string;
  timed?: boolean;
  done: boolean;
  doneAt?: string;
  createdAt: string;
}

export type UsageKind = 'transcribeMinutes' | 'summaries' | 'quizzes' | 'assistant' | 'flashcardSets';
/** A paid subscription, as the server knows it (from Stripe). */
export interface SubscriptionView {
  status: string;
  price: 'plus_monthly' | 'plus_annual' | string;
  renews?: string;
  endsAt?: string;
  cancelAtPeriodEnd?: boolean;
  test?: boolean;
}
/** Your plan, from the server. The server decides what's included; the app only shows it. */
export interface PlanInfo {
  plan: 'free' | 'plus';
  name: string;
  limits: Record<UsageKind, number>;
  used: Record<UsageKind, number>;
  features: { revisionPlan: boolean; revisionPack: boolean; analytics: boolean };
  resetsAt: string;
  /** UniCircle AI is set up on the server. */
  ai: boolean;
  /** AI needs a confirmed university email first. */
  aiNeedsVerify: boolean;
  owner?: boolean;
  prices: Record<string, { plan: string; amount: number; currency: string; interval: string; label: string }>;
  compare?: Record<'free' | 'plus', { limits: Record<UsageKind, number>; features: PlanInfo['features'] }>;
  subscription: SubscriptionView | null;
  payments: { on: boolean; test?: boolean };
}

export interface BackupState {
  uid: string;
  rev: number;
  hashes: Record<string, string>;
  at?: string;
  error?: string;
  items?: number;
}

/** Your UniCircle account on the server. The token is the only key to it, so it never leaves this device. */
export interface Account {
  id: ID;
  token: string;
  /** Proved their university with a code sent to their university email. */
  verified?: boolean;
  /** The server sends codes by email, so Circle needs a confirmed university email. */
  codesOn?: boolean;
  /** The app owner's account: can find students at every university and suspend accounts. */
  admin?: boolean;
  /** Suspended after reports: can't find or message anyone until it's lifted. */
  suspended?: boolean;
}

/** uni: your university's community. course: your course and year. society: made by a student, open to your university. study: private, joined by code. */
export type GroupKind = 'uni' | 'course' | 'society' | 'study';

export interface GroupSummary {
  id: ID;
  kind: GroupKind;
  name: string;
  about: string;
  university: string;
  /** viewer: the admin looking in without being a member. */
  role: 'owner' | 'member' | 'viewer';
  muted: boolean;
  unread: number;
  last: { from: ID; name: string; text: string; at: string } | null;
  owner: { id: ID; name: string } | null;
  /** A study group's invite code, for its members. */
  code?: string;
  created: string;
}

/** A group you could join. No member counts, on purpose. */
export interface GroupFind {
  id: ID;
  kind: GroupKind;
  name: string;
  about: string;
  university: string;
  owner: { id: ID; name: string } | null;
}

export interface GroupMessage {
  id: ID;
  /** Who wrote it: 'me' or their id. */
  fromId: ID;
  text: string;
  at: string;
  clientId?: string;
  pending?: boolean;
  failed?: boolean;
  error?: string;
}

/** Which notifications to send. Message text can be hidden from the lock screen. */
export interface NotifyPrefs {
  messages: boolean;
  groups: boolean;
  friends: boolean;
  deadlines: boolean;
  preview: boolean;
}

export interface AppState {
  profile: Profile;
  account?: Account;
  /** Your plan and this month's AI usage, from the server. */
  plan?: PlanInfo;
  /** Bumped when saved data needs migrating (2: real accounts replaced demo friends and messages). */
  dataVersion?: number;
  modules: Module[];
  sessions: ClassSession[];
  assignments: Assignment[];
  lectures: Lecture[];
  decks: Deck[];
  quizzes: Quiz[];
  exams: Exam[];
  assistant: ChatMessage[];
  people: Person[];
  friends: ID[];
  friendRequests: ID[]; // requests sent to you
  sentRequests: ID[]; // requests you sent, waiting for them to accept
  /** People you blocked. You and they can't find or message each other. */
  blocked?: ID[];
  threads: Thread[];
  /** Your groups (university community, course group, societies, study groups), from the server. Their messages aren't kept on the phone. */
  groups?: GroupSummary[];
  /** What to send notifications for (kept on the server, a copy here). */
  notify?: NotifyPrefs;
  /** Notifications are switched on for this device. */
  pushOn?: boolean;
  campus?: SavedCampus;
  flatmates: FlatmateListing[];
  myFlatmate?: MyFlatmateProfile;
  savedFlatmates: ID[];
  money: Money;
  reminders: Reminder[];
  /** Today's priorities ticked off on the Today screen, so they stay listed (ticked) until tomorrow. */
  ticks?: { day: string; keys: string[] };
  calendarUrl?: string;
  appearance?: 'system' | 'light' | 'dark';
  /** Backup bookkeeping: which account, how far this phone has synced, and a fingerprint of each item as last synced. */
  backup?: BackupState;
  /** Said yes (or no) to sending notes to UniCircle AI. Asked the first time AI would be used. */
  aiConsent?: boolean;
  studyStreak: number;
  lastStudyDay?: string;
  /** Profiles you reported. Their photo is hidden for you straight away. */
  reports?: Report[];
  /** When photos you tried were turned down. Too many in a day pauses uploads. */
  photoStrikes?: number[];
}
