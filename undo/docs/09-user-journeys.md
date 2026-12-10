# 9. User journeys

Each journey lists the steps, what the system does, and the edge cases that must be designed for.
**P1** marks journeys implemented in this repository's Phase 1 code; the rest are specifications.

## J1. Sign up (P1)

1. Welcome screen: "UNDO — Meet Differently", **Create account** and **Sign in**. Only sign-in
   methods the server reports as configured are shown (email always; phone, Apple and Google only when
   their credentials are configured).
2. Create account: email, password (12+ characters; a breached-password check is planned before
   public launch), date of birth, acceptance of Terms and Privacy Notice (versions recorded).
3. Under 18 by date of birth → refused with a neutral message; nothing is stored.
4. Email code screen: 6-digit code sent; resend after 60 seconds; 5 wrong attempts invalidate it.
5. Age check screen (J2).
6. Profile setup (J3).

Edge cases: email already registered ("An account with this email already exists — sign in
instead"; registration is rate-limited per IP to limit account enumeration); banned identifier
(refused with an appeal route); network loss mid-flow (state is server-side; the app resumes at the
right step).

## J2. Age assurance (P1 — with a development stand-in)

1. The app explains why: "UNDO is for adults only. We check age with [vendor]. We only receive the
   result, not your photo or documents."
2. The user completes the vendor flow (facial age estimation; document check if the estimate is close
   to 18).
3. The vendor's signed webhook reports the outcome. Passed → the account can become visible. Failed →
   the account is closed and the user is told how to appeal.

In this repository, until vendor credentials exist, a **development** provider runs instead. It is
labelled on screen as "Development age check — not a real verification", requires typing a
confirmation, and the server refuses to start in production with it enabled.

## J3. Profile setup (P1)

1. Name (as shown), gender, what you're here for (any of Relationship, Casual and Friends), and up
   to three prompts from a fixed list with short answers (optional).
2. Photos: at least one, up to six. Each is uploaded, re-encoded and queued for moderation; the user
   sees "In review" until approved.
3. Bio (500 characters), interests (pick 3–10 from the catalogue), languages, country and city.
4. Discovery preferences: who you want to see, age range, distance.
5. Location: optional device location (snapped to ~1 km on the server); otherwise the city is used.
6. Done → Discover.

## J4. Discover and match (P1)

1. Discover shows one person at a time with photo, name, age, distance (if allowed), intent tags, bio,
   interests and **why you're seeing them** ("You both like climbing and jazz", "You’re both looking
   for friends").
2. Mode switch: **For you** (compatibility) or **Random** with a one-line explanation of each.
3. Like or Pass. A like on someone who already liked you → "It's a match" moment → Message now or
   Keep discovering.
4. Out of people → an honest empty state ("No one else matches your filters right now") with a
   shortcut to widen preferences.

Edge cases: candidate blocked or deleted between fetch and like (like is rejected gracefully); both
like simultaneously (the match is created once — enforced by the unique pair constraint); profile
pending moderation (not shown to others).

## J5. Messaging (P1)

1. Matches list: new matches row and conversations with last message, time, unread dot.
2. Conversation: messages appear in real time; typing indicator and read receipts if both users have
   them on; long-press to react; message failed → tap to retry (idempotent).
3. Menu: view profile, unmatch, block, report.
3a. Voice First: someone who chose **Privacy → Voice messages → Voice First** can only be sent a
   voice note of 5 to 60 seconds by a new match. The match sees "Kim uses Voice First" and a
   **Record a voice note** button instead of the text box; a note under 5 seconds is refused with
   the reason; text, photos and plans unlock the moment Kim replies (no reload needed).
4. Notifications (built for the web app): **Profile → Notifications → Turn on notifications** → the
   browser asks → **Send a test notification**. New messages then arrive as "You have a new
   message" (or the name and text, if **Show names and messages** is on) while UNDO isn't on screen;
   tapping one opens the chat.

## J5b. Soundtrack (Dating section, phase 2)

1. **Profile → Soundtrack** → type a song or artist. The app asks Apple's iTunes Search API
   directly once typing pauses; repeated searches come from the app's memory for a day.
2. Each result has its cover art; tapping it plays 10 seconds of Apple's preview (tap again to
   stop). **Listen on Apple Music** opens the song in Apple Music.
3. **+** adds a song (up to six); **Move up** and the bin reorder and remove; **Save soundtrack**.
   Leaving with unsaved changes asks first.
4. Other people see the songs on your card with a **Music match** when they have songs too, and
   a line saying why ("You both picked …", "You both like …").

Edge cases: Apple busy or offline (the app says so and nothing is saved); a preview that won't
play (the row says so); 15 searches in a minute (the app asks to wait a few seconds).

## J5c. Profile Coach (Dating section, phase 3)

1. **Profile → Profile Coach** → **Describe yourself** (20 to 1,000 characters: personality,
   interests, niche). The screen says what is sent to Claude (Anthropic's AI): the photos, this
   text, bio, prompt answers, interests, languages, what they're looking for and songs; never name,
   age, gender or location.
2. **Review my profile** (up to a minute; 5 a day). Each photo gets a score out of 10 for how well
   it works on a dating profile (never a score of the person), what works, what to try, and labels
   such as Lighting, Sunglasses or hat, Group shot or Might not show you.
3. **Suggested order** with the reason → **Use this order** puts the photos in that order (photos
   added since the review keep their place after them).
4. Three **bio options** in their own voice → **Use this bio** (asks first; replaces the bio).
5. **Prompt help**: a better answer for prompts they've answered, or a new prompt if they have room
   → **Use this answer** / **Add this prompt** (asks first).
6. **Delete this review** removes it. Nothing changes on the profile unless they choose it.

Edge cases: no photos (the screen asks for one first); photos changed since the review (it says
so and suggests a new review); the AI busy (try again in a minute); the AI declines (the screen
says so and nothing is saved); the daily limit (try tomorrow).

## J5d. Spark (Dating section, phase 3)

1. After a match, a **Spark** bar sits at the top of the chat with the chemistry bar (6 steps). It
   is hidden while Voice First applies, until the first reply.
2. Opening it asks the first question for both people (light, "this or that"). Questions are
   written by Claude from both public profiles; Spark never reads the chat.
3. Each answers privately (pick an option and maybe say why, or write an answer). Until the other
   answers, they see "Waiting for Kim" and can change their answer; the other person's chat bar
   says "Sam answered. Answer to see theirs".
4. When both have answered, both answers show for both, live, and the bar moves one step.
   **Next question** asks the next one, getting deeper: rounds 1–3 are choices, 4–6 open questions.
5. When the bar fills (6 answered together), Spark suggests a first-date idea somewhere public,
   low-cost and easy to leave, with why it suits them; **Another idea** asks again. Spark keeps
   asking up to 12 questions per match.

Edge cases: the other person's account is suspended (Spark pauses); unmatch or block (all Spark
rounds go with the match); a report includes the revealed answers; the AI busy or declining
(the screen says so, try again).

## J6. Block, report, unmatch (P1)

1. Report: choose a reason (underage, sexual content, harassment, hate, threats, self-harm,
   scam or fraud, fake profile, spam, intimate image abuse, child sexual exploitation, other), add
   details, submit. The report copies recent messages as evidence, then (by default) blocks.
2. Block: the other person disappears everywhere, immediately, in both directions; the match and
   conversation are removed for both.
3. Unmatch: removes the match and conversation; the two people will not be shown to each other again.

## J7. Moderator handles a report (P1 via admin API; console in Phase 2)

1. Moderator lists open reports, highest priority first (underage and child exploitation first).
2. Opens the report: profile snapshot, evidence, reporter's note, the reported user's history of
   actions.
3. Decides: dismiss, warn, suspend (with end date) or ban. A reason is mandatory. Ban revokes all
   sessions immediately and stores a keyed hash of the email to prevent re-registration.
4. Every action writes to the audit log. Child sexual exploitation reports follow the incident
   runbook (preserve evidence, escalate to the designated lead, report to the authorities).

## J8. Delete account and export data (P1)

- Export: Settings → Your data → Download. Returns a JSON file of the user's profile, photos list,
  preferences, likes they made, matches, messages they sent, reports they filed and their age-check
  outcomes.
- Delete: Settings → Delete account → enter password → confirm. Sessions end, photos are deleted
  from storage, the account and its matches and conversations are removed, and messages the user
  sent that remain in reports keep only the content needed as evidence. If the account is banned, a
  hashed identifier is kept to prevent re-registration.

## J9. Spin the Wheel (Phase 2)

1. Wheel screen shows today's spins left and the mode (Compatibility / Random) with "How this
   works".
2. Spin: the server picks the result first (respecting allowance and filters), then the wheel
   animates with real physics to that result; haptics tick per segment; sound if not muted;
   "Reduce motion" shows a short cross-fade instead.
3. Reveal: profile card with reasons. Like / Pass / Spin again (if spins remain).
4. Out of spins: shows when spins reset; Premium shows its allowance — never a pay-per-spin offer.

## J10. Stranger Chat (Phase 2, behind a go/no-go gate)

1. Entry requires: age verified, selfie liveness passed, account older than 24 hours, no active
   restrictions, and Stranger Chat open (staffed hours).
2. First time: the rules (no nudity, no minors, be kind, you can leave any time, how reporting and
   evidence work) and camera/microphone permission.
3. Start → "Finding someone…" with preferences (country, language, interests).
4. Connected: partner's verified first name, age, country and photo; video blurred until both
   reveal; controls: mute, camera off, Next, Like, Report.
5. Mutual Like → match and conversation. Next → back to the queue. Report → call ends, partner
   blocked, report filed with evidence frames.
6. Connection drops → automatic reconnect for 10 seconds, then the pairing ends gracefully.

## J11. Mutuals (Phase 2)

1. Add a connection by username/QR code or by accepting a request; optional contact discovery
   (explicit permission screen; numbers matched and discarded).
2. Mutuals (in Discover) shows people connected to your connections, with the count of shared connections
   (and their names only if those connections allow it).
3. Like privately; mutual like → match.

## J12. AI Best Friend (Phase 3)

1. First open: "I'm your AI Best Friend — an AI, not a person." Choose a name, tone and humour level;
   memory on/off.
2. Chat with streaming replies. Quick actions: "Help me reply" (draft only, never sent automatically),
   "Plan a date idea", "I need to vent".
3. If messages show crisis signals: the AI switches to a serious, supportive tone and shows crisis
   resources for the user's country; this cannot be turned off.
4. Memory screen lists what it remembers; each item can be deleted; "Forget everything" wipes all.

## J13. Plan and book an outing (Phase 4)

**Built so far, Planner Lite (plan only):** in a chat, the menu → **Plan something** → name the
plan → suggest ideas (what, optionally where, and a day and time) → both vote yes or no →
either person confirms an idea you both said yes to. The plan shows at the top of the chat for
both of you; once confirmed it offers **Add to calendar**, **Open in Maps**, **Share with a
friend**, **Change plans** and **Cancel**. **Profile → Your plans** lists them. Nothing is booked or
sold, and there are no listings yet: the steps below are the Phase 4 version.

1. From a conversation or the Planner tab: **Plan something** → choose a category (cinema, bowling,
   comedy…) → browse listings with filters (area, price, date).
2. Add 1–3 options to an outing and invite the match or a group. Members vote; the organiser
   confirms the winning option and time.
3. Booking by mode:
   - **Book on UNDO**: choose quantity → price including all fees → pay with Apple Pay / Google Pay
     / card (Stripe) → confirmation only after the payment webhook → tickets and calendar file.
   - **Book with partner**: "You'll book on ODEON's site" → in-app browser → UNDO records the click.
   - **Plan only**: the time and place are confirmed; nothing is sold.
4. Itinerary in the conversation; reminders; cancellation according to the snapshot policy;
   refunds tracked in booking history.

## J14. Business onboarding and a sponsored campaign (Phase 4)

1. Venue signs up in the business dashboard → company details → Stripe Connect onboarding → UNDO
   approval.
2. Creates venue, photos (moderated), listings and slots.
3. Creates a campaign: listings, cities, categories, dates, budget, bid → submitted for ad review →
   active.
4. Dashboard: impressions, clicks, bookings, spend; invoices.

## J15. Buy Premium (Phase 3)

1. Premium screen lists benefits precisely ("browse a wider discovery range — it does not guarantee
   matches"), price including VAT, renewal terms and how to cancel, before purchase.
2. Purchase via App Store / Google Play (in the apps) or Stripe (web).
3. Entitlements update within seconds via webhook; renewal reminders; cancel in two taps (store
   subscription management or web).

## J16. Introduce two friends (Dating section, phase 4)

1. A member with at least two Connections opens Connections → **Introduce two friends** (or
   Matches → Intros → Introduce two friends), picks two and writes why they'd click (no links).
2. Optionally **Set it up as a blind date**: a day and time 3 hours to 14 days ahead, a vibe and
   an area. Both people must be verified.
3. Each person sees the intro under Matches → **Intros** with the other's card (no photos for a
   blind date) and the note, and taps **Yes, I'm in** or **No thanks**. Answers are private.
4. Both yes: a match (and for a blind date, a meet-up with a suggested public venue). The friend
   sees "Matched". A no is never shown: the friend and the other person see "waiting" until the
   intro runs out (7 days, or 2 hours before a blind date), and the person who said no isn't asked
   about the same person again for 90 days, by anyone.

Edge cases: "Friends can introduce me" off, a block, an existing match or an open intro all give
the friend one answer: "You can't introduce these two right now" (open intros by the same friend
say so). The friend can withdraw. A block closes the intro.

## J17. Blind Date (Dating section, phase 4)

1. A verified member opens IRL → **Blind date**, picks a day, a time window, a vibe and an area
   (near them, or found by name), and joins the pool.
2. When someone else waiting fits (same vibe, at least an hour in common, areas within 10 km, both
   people's filters, not a Connection), both get a match with no photos and a start time on the
   half hour; the app suggests a public place near the middle.
3. In the chat, the banner opens the details: time, place (**Open the map**), safety (share with
   a trusted contact) and, from an hour after the start, **Reveal my photos**. Photos show only
   when both have revealed.

Edge cases: no venue found (retried, then "pick a busy public place"), at most 3 coming up, the
pool entry ends 2 hours before the window ends, unverified members are told to complete the ID
check.

## J18. Right Now (Dating section, phase 5)

1. A verified member opens the **Right Now** tab, picks coffee, food, drinks, a walk or casual
   (casual needs the Casual tag), 1 to 4 hours, and their profile location or where they are now.
2. They see people within 10 km free for the same thing, with rounded distance and until when,
   and tap **Ask**. The other person sees the request and taps **Let's meet** or **No thanks**.
3. A yes is a match, both availabilities end, and the chat opens with a suggested public place
   between them and the safety tools. Otherwise it all ends by itself.

## J19. Share a date with a trusted contact (Dating section, phases 4 and 5)

1. Profile → **Trusted contact**: a name and email. They're told nothing until something is shared.
2. In a Blind Date or Right Now chat, the banner → **Share with …**, pick a check-in time, confirm.
   The contact gets an email with who, what, when and where and a private safety link.
3. **I'm OK** (they're emailed that you're fine), **Give me 30 more minutes**, **Check on me** (they're
   emailed to call or message you now) or **Stop sharing** (the link stops showing the details).
   If the check-in time passes with nothing, they're emailed once.

## J20. IRL events and plans (Dating section, phase 5)

1. IRL → **Events**: listings near you (25 km) or with nearby cities (80 km) for the next 30 days.
   Open one: Tickets (on Ticketmaster), **I'm going**, and **Show me to others going** (off by
   default). People who show themselves see each other and can like.
2. IRL → **Plans** → **Host a plan**: title, time, area, the exact address (private), cap, vibe and
   who it's for. People within 50 km who fit ask to join with a note; the host approves.
3. Approved people see the address and join the group chat; the host can remove people or cancel;
   anyone can leave or report the host.
