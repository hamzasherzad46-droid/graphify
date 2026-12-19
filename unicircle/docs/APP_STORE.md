# UniCircle on the App Store

What Apple checks, what UniCircle does about it, and what to type into App Store Connect.
Updated 18 December 2026.

## Links to give Apple

| App Store Connect box | Value |
| --- | --- |
| Privacy Policy URL | `https://unicircle-fpnq.onrender.com/privacy` |
| Support URL | `https://unicircle-fpnq.onrender.com/support` |
| Bundle ID | `uk.unicircle.app` |
| Devices | iPhone only (`supportsTablet: false`), so no iPad screenshots are needed |

## Rules Apple applies, and how UniCircle meets them

**1.2 People can post and chat (user-generated content).** Apple wants all five of these, and UniCircle has them:

1. A filter for objectionable content. Names, courses, group names and flatmate listings with
   swearing, sexual words or slurs are refused in the app and on the server, and slurs are starred
   out of messages (direct and group).
2. A way to report people. Use the ••• menu in a chat or Report on a profile; in a group, press
   and hold a message (or Report this group in its details). Reports go to the admin by email,
   with what was said and where.
3. A way to block people. Blocking hides both people from each other everywhere, and either person
   can unblock from Profile → Blocked people.
4. Acting on reports quickly. The Community rules promise a review within 24 hours. Three different
   people reporting someone within a week pauses that person straight away. The admin can suspend
   or lift a suspension from any profile, and delete any group message or group. Whoever runs a
   society or study group can delete messages in it and remove people.
5. Published contact details: Profile → Contact us, and the Support URL.

Everyone agrees to the Community rules and Privacy policy before they join.

**5.1.1 Privacy.**

- The privacy policy is inside the app (Profile → Privacy policy), linked on the last sign-up
  screen, and at the URL above. It covers what Apple asks for: what is collected and how, every use,
  who it's shared with (and that they protect it), how long it's kept, and how to withdraw consent,
  get a copy and delete it. It's also written to UK GDPR (who the controller is, legal reasons,
  transfers outside the UK, rights, the ICO).
- Every promise in it is enforced in code: accounts not opened for 2 years, reports after a year,
  crash reports after 90 days, AI usage counts after 13 months and suspension records after 2 years
  are deleted automatically (`chat-worker/src/retention.js`, tested by the `retention` suite).
- Data minimisation (5.1.1(iii)): no phone number, contacts, date of birth or passwords; the
  university email isn't stored, only a keyed fingerprint; location, recordings, photos and Money
  stay on the phone. Only friends see when someone is online.
- Accounts can be deleted inside the app (5.1.1(v)): Profile → Delete account. It deletes
  everything on the server at once and cancels Plus first.
- Download my data gives a full copy straight away.
- Every permission message explains what it's for. Photos, microphone and location are each asked
  for only when they're first needed; the camera isn't used.
- Sign-up says people must be 16 or over and agree to the Community rules and Privacy policy.

**5.1.2(i) AI.** UniCircle AI sends a student's notes or recording to the UniCircle server, where
Cloudflare Workers AI processes it. The app asks first ("Use UniCircle AI?", with "Not now"), the
first time AI would be used, and nothing is sent before a yes. The question and the privacy policy
name Cloudflare Workers AI. The student can switch it off in Profile → Plan and AI; the phone's own
study tools are used instead.

**3.1.1 In-app purchase.** UniCircle Plus is sold with Stripe on the web app only. The iPhone app
shows no prices, buttons or links for buying it; it says Plus isn't available in the app yet, and
offers Restore purchases for a subscription bought on the web (3.1.3(b), multiplatform services).
Before Plus is sold in the iPhone app, add Apple in-app purchase (StoreKit) with the same two
prices and have the server check Apple's receipts the same way it checks Stripe.

**4.8 Sign in with Apple is not needed.** UniCircle has its own login (a code sent to a university
email address) and no Google, Facebook or other third-party sign-in. If Google sign-in is ever
added, Sign in with Apple must be added too.

**2.5.4 Background audio.** The `audio` background mode is used only so a lecture recording keeps
going when the screen locks. iOS shows the red recording indicator the whole time.

**2.1 Reviewers need to be able to log in.** Use the review login below.

**Export compliance.** UniCircle uses only standard HTTPS, so `usesNonExemptEncryption` is `false`
and Apple won't ask about encryption on every upload.

**Privacy manifest.** UniCircle's own privacy manifest is in `app.json` → `ios.privacyManifests`.
It declares no tracking and lists the data the server holds and the system APIs used.

**Notifications (4.5.4).** Off until the student taps Turn on notifications in Profile →
Notifications, and the app works fully without them. They're only for messages, groups, friend
requests and the student's own deadlines, never for advertising, and each kind can be switched off.

## Review login (for Apple's reviewers)

Reviewers can't receive a code at a UK university email address, so the server has a special login
for them:

1. When you're ready to submit, ask Claude to turn on the review login. That sets two Cloudflare
   secrets on `unicircle-chat`: `REVIEW_EMAIL` and a 6-digit `REVIEW_CODE`.
2. In App Store Connect → App Review Information, leave **Sign-in required** ticked and fill in:
   - **User name:** the review email
   - **Password:** the 6-digit code
   - **Notes:** paste the text below.

> UniCircle is for students at UK universities. Normally you prove your university by entering a
> code sent to your university email address. For App Review we've set up a login that doesn't
> need a university email:
>
> 1. Open the app, tap Get started and fill in the short sign-up. Any name, course and university
>    will do, for example University of Manchester.
> 2. Go to the Circle tab. Enter the review email shown in the User name box, then tap Send code.
>    No email is sent.
> 3. Enter the 6-digit code shown in the Password box.
>
> You'll join a test group of two demo students. Messages and friend requests work, and the demo
> students reply automatically. Real students never see the test group.
>
> Safety features (Guideline 1.2):
>
> - Report or block: the ••• button at the top of a chat, or the Report and Block links on a
>   profile.
> - Blocked people: Profile → Blocked people.
> - Community rules, Privacy policy and Contact us: Profile → Privacy and safety.
> - Delete account: Profile, at the bottom.
>
> Background audio is used only to keep a lecture recording going when the screen locks.

## Privacy label (App Store Connect → App Privacy)

- **Do you or your partners collect data?** Yes.
- **Do you or your partners use data for tracking?** No. (So the app never shows Apple's tracking
  prompt, and none is needed.)

For each data type below, answer: **collected**, **linked to the user's identity**, **not used for
tracking**, purpose **App Functionality** only. This matches `ios.privacyManifests` in `app.json`.

| Data type | What it is in UniCircle |
| --- | --- |
| Contact Info → Name | Shown to other students at the same university |
| Contact Info → Email Address | University email, used once to check the university (only a fingerprint is kept) |
| Identifiers → User ID | The account |
| Identifiers → Device ID | The push token for notifications, only if they're turned on (deleted when they're turned off) |
| User Content → Emails or Text Messages | Messages between friends and in groups |
| User Content → Audio Data | A recording sent for transcription, only when the student asks (not kept) |
| User Content → Other User Content | Profile, flatmate listing, notes and mock exam answers sent to UniCircle AI, the study backup |
| User Content → Customer Support | Contact us messages |
| Purchases → Purchase History | A Plus subscription (status, price, renewal date) |
| Usage Data → Product Interaction | How many times each AI tool was used this month (for the allowance) |
| Diagnostics → Crash Data | Crash reports (the error and the screen, never what was typed) |

Not collected: location (it stays on the phone), photos, contacts, health, financial info (Money
stays on the phone; cards are handled by Stripe), browsing or search history, sensitive info and
device IDs.

## Age rating

Answer the questionnaire honestly. The answers that matter:

- **Messaging and chat:** Yes.
- **User-generated content:** Yes.
- **Everything else:** None.

The Community rules say people must be 16 or older. If Apple's suggested rating is lower than 16+,
choose 16+ anyway.

## UK law (not Apple, but needed)

- **ICO data protection fee.** Anyone in the UK who decides how personal data is used must pay the
  Information Commissioner's Office a yearly fee (£52 for most small organisations, at ico.org.uk →
  "Pay the data protection fee"), unless exempt. The ICO has a short self-check on the same page.
- **Who runs UniCircle.** The privacy policy says it's run by "an independent developer in the
  United Kingdom". UK GDPR asks for the controller's identity, so add your name or business name
  there before launch (`src/app/privacy.tsx`, "Who we are").
- **Emails to the team.** Reports and Contact us messages arrive by email. The policy promises
  they're deleted within a year of being dealt with, so clear them from that inbox.

## Before you can submit

- Join the Apple Developer Program. It costs $99 a year and isn't paid yet.
- Build the iPhone app with EAS (`eas build -p ios`) and upload it (`eas submit -p ios`).
- For message notifications in the iPhone app: run `eas init` once (it adds the project ID to
  `app.json`), and let EAS create the push key when it asks during `eas build`. Deadline reminders
  work without this.
- Take screenshots on a 6.9-inch iPhone.
- Turn on the review login (see above).
