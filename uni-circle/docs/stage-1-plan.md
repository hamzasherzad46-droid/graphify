# Uni Circle: Stage 1 plan

Two things to approve: the **folder structure** and the **database schema**
(`supabase/migrations/20261213000001_schema.sql`).

## 1. Folder structure

The app lives in `uni-circle/`, the same way `project-atlas/` has its own folder in this repo.

```
uni-circle/
├── app/                          # Screens. Expo Router turns each file into a route.
│   ├── _layout.tsx               # Root: theme, data (TanStack Query), auth gate
│   ├── (auth)/                   # Signed-out screens
│   │   ├── sign-in.tsx           #   enter uni email
│   │   └── verify.tsx            #   enter 6-digit code
│   ├── (onboarding)/             # First-run setup, in this order
│   │   ├── birth-year.tsx
│   │   ├── university.tsx
│   │   ├── course.tsx            #   course + year
│   │   └── modules.tsx
│   ├── (tabs)/                   # The five tabs
│   │   ├── _layout.tsx           #   tab bar (Social locks during focus mode)
│   │   ├── index.tsx             #   Home
│   │   ├── timetable.tsx
│   │   ├── study.tsx
│   │   ├── social.tsx
│   │   └── profile.tsx
│   ├── lecture/[id].tsx          # Notes / Highlights / Key terms / Summary / Transcript
│   ├── record.tsx                # Recorder
│   ├── search.tsx                # Search across all transcripts
│   ├── quiz/[recordingId].tsx
│   ├── flashcards/[recordingId].tsx
│   ├── tutor/[moduleId].tsx
│   ├── assignments/[id].tsx      # Brief review, task list, emergency mode
│   ├── grades/[moduleId].tsx     # Grade calculator
│   ├── focus.tsx
│   ├── money/                    # "Safe to spend today" (added 23 Dec 2026)
│   │   ├── index.tsx             #   the number, spending, bills, income
│   │   └── item.tsx              #   add or change one bill or payday
│   ├── chat/[id].tsx
│   ├── friends.tsx
│   ├── settings/…                # theme, privacy, notifications, export, delete
│   └── admin/reports.tsx         # Only visible to you (profiles.is_admin)
│
├── src/
│   ├── components/ui/            # Shared building blocks: Button, Card, Screen, EmptyState…
│   ├── theme/                    # Colours (light/dark, one accent, module colours), spacing, type
│   ├── lib/                      # Supabase client, query client, date helpers
│   └── features/                 # One folder per job. Each holds its data hooks + logic.
│       ├── auth/  timetable/  recording/  lectures/  study/  tutor/
│       ├── assignments/  grades/  focus/  social/  notifications/  settings/  money/
│       └── grades/calculator.ts  # Pure maths: easy to test
│
├── shared/                       # Code used by BOTH the app and the Edge Functions
│   └── ai-schemas.ts             #   zod schemas that validate all AI JSON
│
├── supabase/
│   ├── config.toml
│   ├── migrations/               # Database changes, applied in date order
│   │   ├── 20261213000001_schema.sql     ← this stage
│   │   └── …_rls.sql, …_storage.sql      ← stage 2
│   ├── seed.sql                  # Starter list of UK universities + domains
│   ├── tests/                    # Row-level security tests (pgTAP, runs with `supabase test db`)
│   └── functions/                # Edge Functions (server code; holds the AI keys)
│       ├── _shared/              #   Claude client, speech-to-text interface, push sender
│       ├── sync-timetables/      #   every 6 hours
│       ├── process-recording/    #   transcribe → notes → study items → push
│       ├── generate-study-items/ #   more questions on demand
│       ├── tutor/
│       ├── scan-brief/
│       ├── send-reminders/       #   lecture, deadline and digest reminders (scheduled)
│       ├── notify-message/       #   chat pushes (skips focus sessions)
│       ├── export-data/
│       └── delete-account/
│
├── tests/                        # App-side tests (grade calculator etc.)
├── app.json  eas.json  package.json  tsconfig.json
└── .env.example                  # Names of settings, no real values
```

Why this shape: screens stay thin, and the real logic sits in `src/features/<job>/`.
When something breaks in, say, assignments, there is one place to look.
Anything that talks to an AI runs in `supabase/functions/`, so no key ever ships inside the app.

## 2. Schema decisions, in plain English

**Private by default.** The schema switches row-level security on for all 26 tables
and adds no permissions yet, so at this point no app user can read anything.
Stage 2 adds the rules that open up exactly what each person may see.

**Columns I added beyond your list.** Each one is needed by a feature you asked for:

| Table | Added | Why |
|---|---|---|
| profiles | `is_admin` | Protects the admin reports view |
| enrolments | `colour`, `recording_permission_at` | Per-module timetable colour; the one-time recording permission tick |
| timetable_sources | `last_error` | Shows "couldn't sync your calendar" |
| events | `title`, `source_id`, `reminder_sent_at` | Events need a name; links ICS events to their feed; stops duplicate reminders |
| recordings | `title`, `error`, `attempts` | Shows progress/failure; counts retries |
| assignments | `reminders_sent` | Sends the 7/3/1-day reminders once each |
| assignment_tasks | `marks_impact` (1–5) | Emergency mode sorts by this |
| conversations | `last_message_at` | Sorts the chat list |
| conversation_members | `last_read_at` | Unread count on Home |
| study_sessions | `created_by` | Lets the creator edit the session |
| reports | `reviewed_by` | Records who reviewed a report |
| notification_prefs | `last_digest_at` | Enforces "digest at most once a day" |
| most tables | `id`, `created_at` | Standard |

Marking criteria and submission requirements both go in `assignments.criteria`
(as `{ marking: [...], submission: [...] }`) so I didn't need an extra column.

**Other choices**
- **Transcripts and notes are one-per-recording**, so they use `recording_id` as their key.
- **Friendships are stored once per pair.** The smaller id always goes in `user_a`, so
  "A→B" and "B→A" can't both exist.
- **Sharing.** A share points at a recording plus a type: `lecture_notes` or `quiz_deck`.
  Sharing notes never exposes the audio or the transcript.
- **Under-18 check.** We only know the birth year, so I'll play safe: someone counts
  as under 18 until the calendar year in which they turn 19 (`current year − birth_year ≤ 18`).
  That can hide a newly-18 student from discovery for a few extra months, but it never
  lets someone under 18 slip through.
- **Focus timer survives restarts.** The end time lives in the database (`ends_at`),
  not just in the phone's memory. A session counts as active when `ended_at` is empty
  and `ends_at` is in the future.
- **Transcript search.** `search_vector` is filled in automatically from the text
  (English stemming, so "photosynthesising" matches "photosynthesis").

**Added later: "Safe to spend today" (23 Dec 2026).** You asked for this to go into the app.
It has its own four tables: `money_settings`, `money_items`, `money_log`, `money_confirmations`.
- **Only the owner can ever read them.** Not friends, not admins, and there's no way to share them.
- **They're deleted with the account.** The stage 9 data export must include them.
- **Amounts are whole pence**, so there are no rounding errors.
- **Nothing connects to a bank**, and no account numbers are stored.
- The maths is in `src/features/money/calculator.ts`. When something is unclear it picks the smaller number.

## 3. How I checked it

I ran the migration on a fresh Postgres 16, using a stand-in for Supabase's `auth.users`.
It created all 26 tables with RLS switched on and no errors.
