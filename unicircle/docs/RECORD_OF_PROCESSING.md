# UniCircle: record of processing activities (UK GDPR Article 30)

Last reviewed: 23 December 2026. Review it whenever UniCircle starts collecting something new, starts
using a new company, or changes how long it keeps something, and at least once a year.

This is a working record, not legal advice. It matches the in-app privacy policy
(`src/app/privacy.tsx`) and what the server code actually does (`chat-worker/src/`). If they ever
disagree, the code is what happens: fix whichever is wrong.

The ICO says organisations with fewer than 250 staff must keep this record for processing that isn't
occasional, could be a risk to people, or involves special category data. UniCircle's processing is
ongoing, so keep it. ICO guidance:
[documenting processing activities](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/accountability-and-governance/documentation/how-do-we-document-our-processing-activities/),
[who needs to](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/accountability-and-governance/documentation/who-needs-to-document-their-processing-activities/).

## 1. Who is responsible

| | |
|---|---|
| Controller | An independent developer in the United Kingdom (**name and address to add**) |
| Contact | The in-app Contact us form (Profile → Contact us), which emails the team through Brevo |
| Data protection officer | Not required (no large-scale monitoring or special category data) |
| ICO registration | **To do:** pay the data protection fee (£52 a year, or £47 by direct debit): [ICO fee guide](https://ico.org.uk/fee-guide) |

## 2. Whose data

- **Students** who use UniCircle (aged 16 and over; it isn't meant for anyone younger).
- **People who contact us** through Contact us or a report.
- No special category data is asked for (health, religion, ethnicity, politics, sexuality). The
  privacy policy asks people not to add it, and who belongs to a society is never shown.

## 3. Processing activities

Most study data (timetable, notes, recordings, Money, photos) stays on the student's own phone or
browser and never reaches the server. These are only the things the server or another company
handles.

| # | Activity and purpose | Data | Lawful basis | Who handles it | Kept for |
|---|---|---|---|---|---|
| 1 | **Account and profile:** run the account and show the profile to students at the same university | Name, university, course, year, when the app was last opened | Contract | Cloudflare | Until deleted; automatically after 2 years unopened (unless paying for Plus) |
| 2 | **Checking someone is a student:** send a 6-digit code to their university email, and stop one email confirming more than one account | University email (used once, not stored), one-way fingerprint (hash) of it, the code | Legitimate interests (keeping Circle to real students) | Cloudflare, Brevo (sends the code) | Code: 15 minutes. Fingerprint: as long as the account. After a suspension: 2 years |
| 3 | **Signing in:** keep phones signed in without passwords | A random sign-in key per phone, stored hashed | Contract | Cloudflare | Until signed out or the account is deleted |
| 4 | **Friends and messages** | Friends, requests, blocks, messages, online status (friends only) | Contract | Cloudflare | Latest 1,000 messages per conversation; the rest until the account is deleted |
| 5 | **Groups and communities:** university, course and year, private study groups and society groups | Group membership, group messages | Contract | Cloudflare | Latest 1,000 messages per group; until the account is deleted |
| 6 | **Flatmate listings** | The listing the student writes | Contract | Cloudflare | While it's switched on, or until the account is deleted |
| 7 | **Cloud backup and sync** of study data, once the university email is confirmed | Modules, timetable, deadlines, reminders, exams, revision plans, holidays and study settings (most in a day, days off), lecture transcripts and summaries, flashcards, quizzes, focus sessions, mock exam results (not recordings, Money or photos) | Contract | Cloudflare | Until the account is deleted |
| 8 | **UniCircle AI:** summaries, flashcards, quizzes, mock exams and marking, answers, revision plans, transcription | The notes, question, written answer or recording sent for that one request; how many times each tool was used each month (numbers only) | Consent (asked before first use; can be switched off) | Cloudflare (Workers AI) | Content: not kept after the answer is sent. Usage counts: this month and the 12 before |
| 9 | **Plus subscriptions** | Plan, status, price, renewal date, Stripe customer number. Card details go straight to Stripe and never reach UniCircle | Contract; legal obligation for payment records | Stripe (also its own controller for card and billing data) | Plan details: until the account is deleted. Stripe keeps payment records as the law requires |
| 10 | **Notifications** | What the student wants to hear about, a push address per device, and on the web the words and times of upcoming reminders (deadlines, classes, studying, focus timer). Money reminders, off until switched on: on the web, the day and a general sentence only. The app leaves out amounts and names, and the server refuses a money reminder with a currency sign or a digit in it | Consent | Cloudflare, Expo (apps), Apple, Google, Mozilla, Microsoft (delivery) | Push address: until notifications are turned off, the account is deleted, or the device stops accepting them. Reminders: deleted as each is sent |
| 11 | **Timetable link (web version only):** fetch the student's university calendar because browsers can't | The link, for the moment it's fetched | Contract | Cloudflare | Not kept. The link itself stays on the student's device |
| 12 | **Safety:** reports, blocks, the word filter, pausing an account after 3 reports in a week, suspensions | Reports and the messages they're about, the reporter, the person reported | Legitimate interests (keeping people safe) | Cloudflare, Brevo (emails reports to the team) | 1 year, or until either account is deleted. Report emails: deleted within a year of being dealt with |
| 13 | **Contact us** | The message, and the reply address the person gives | Legitimate interests (answering people) | Brevo (sends it to the team's inbox) | Deleted within a year of being dealt with |
| 14 | **Stopping abuse:** limits on sign-ups, codes and messages | IP address | Legitimate interests | Cloudflare | Deleted within a day |
| 15 | **Crash reports** | The error and the screen it happened on (never what was typed) | Legitimate interests (fixing faults) | Cloudflare | 90 days, at most the latest 500 |
| 16 | **Hosting the web version** | Requests to the website, including IP address | Legitimate interests | Render | As in Render's own logs |
| 17 | **Maps and place search** | The map area viewed and places typed, sent from the device | Legitimate interests (showing the campus map); location permission is consent, and the location itself stays on the device | OpenFreeMap (map pieces), OpenStreetMap Nominatim (searches) | Under their own policies. UniCircle doesn't send who the person is |

The clean-up that enforces most of these periods is `chat-worker/src/retention.js`. It runs every
6 hours while the server is in use, and the server tests check it.

## 4. Companies that process data for UniCircle

Keep a copy (PDF or a screenshot with the date) of each agreement in a private folder. That is your
evidence that a contract is in place.

| Company | What for | Agreement | What to do |
|---|---|---|---|
| Cloudflare | Server, storage, UniCircle AI | Data Processing Addendum, part of the Self-Serve Subscription Agreement: [cloudflare.com/dpa](https://www.cloudflare.com/dpa) | Nothing to sign for a self-serve account. Save a copy of the current version |
| Brevo | Code emails, reports, Contact us | DPA is Appendix 3 of the Terms of Use ([Brevo help](https://help.brevo.com/hc/en-us/articles/15403782599570-Where-can-I-find-the-Data-Processing-Agreement-DPA), [terms](https://www.brevo.com/legal/termsofuse/)) | Save a copy. If your account settings offer a DPA to accept or download, do that too |
| Stripe | Plus payments | DPA forms part of the Stripe Services Agreement: [stripe.com/legal/dpa](https://stripe.com/en-gb-se/legal/dpa) | Nothing to sign. Save a copy |
| Render | Web version hosting | DPA supplements Render's terms: [render.com/dpa](https://render.com/dpa) | Save a copy |
| Expo | Notifications to the apps | No standalone DPA found; see [Expo GDPR page](https://docs.expo.dev/regulatory-compliance/gdpr) | Ask Expo support for their DPA before the apps go live with push |
| Apple, Google, Mozilla, Microsoft | Delivering notifications | Their platform terms | None. Notifications are encrypted so only the device can read them (web push) |
| OpenFreeMap, OpenStreetMap | Map pieces and searches | Their own policies (they act for themselves) | None |

## 5. Data outside the UK

Cloudflare, Stripe, Render, Expo, Apple, Google, Mozilla and Microsoft may handle data in the United
States, and Brevo in the European Union. Transfers rely on:

- **EU:** UK adequacy regulations for the European Economic Area.
- **US:** the UK Extension to the EU–US Data Privacy Framework (the "data bridge") for companies
  certified under it with the UK Extension, or otherwise the UK International Data Transfer
  Agreement or Addendum built into each company's DPA.

Check once a year that each US company is still certified with the UK Extension on the
[Data Privacy Framework list](https://www.dataprivacyframework.gov/list).

## 6. How it's kept safe

- HTTPS everywhere between the app, the server and the companies above.
- No passwords exist. Sign-in keys and email fingerprints are stored only hashed.
- The server only accepts requests it expects: size limits, rate limits and input checks. The
  timetable fetch only reaches public https addresses and checks every redirect.
- Only the UniCircle team can reach the Cloudflare account. Use a strong unique password with
  two-step sign-in on Cloudflare, Brevo, Stripe and Render.
- Secrets (Brevo and Stripe keys, webhook secret) are stored as Cloudflare secrets, never in code.
- Automated tests cover sign-in, privacy limits, deletion and the clean-up rules.

## 7. People's rights: how each is met

| Right | How |
|---|---|
| Access and portability | Profile → Download my data (immediate, one file) |
| Correction | Profile: name, course and year |
| Erasure | Profile → Delete account (cancels Plus first; deletes server data straight away) |
| Withdraw consent | Switch off UniCircle AI or notifications in Profile, or permissions in the phone's Settings |
| Object, restrict, anything else | Contact us. Answer within one month, free |
| Automated decisions | Pausing after 3 reports is never permanent without a person checking; Contact us for a review |

## 8. If something goes wrong (a breach)

1. Stop it: revoke the leaked key or token, lock the account, or take the affected route offline.
2. Write down what happened, when, what data and how many people.
3. If it could put people at risk, report it to the ICO within 72 hours of finding out:
   [ICO breach reporting](https://ico.org.uk/for-organisations/report-a-breach/).
4. If it's a high risk to people, tell them without delay (in the app and by email where possible).
5. Keep a note of every breach, even ones that didn't need reporting.

## 9. Still to do

- Add the controller's name and address (section 1 and the privacy policy's "Who we are").
- Pay the ICO data protection fee.
- Save copies of the Cloudflare, Brevo, Stripe and Render agreements; ask Expo for theirs.
- Consider a short data protection impact assessment (DPIA) for UniCircle AI and for the 16–17 year
  olds who may use it: the ICO recommends one for new technology and young users. ICO guidance:
  [DPIAs](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/accountability-and-governance/data-protection-impact-assessments-dpias/).
- Rotate the Brevo key (it appeared in a log earlier).
