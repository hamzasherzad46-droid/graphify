# 3. Legal and regulatory risks

> **Not legal advice.** This is an engineering team's map of the obligations it must build for, made
> from public sources in December 2026. It tells counsel where to look; it does not replace them.
> Budget for a UK solicitor specialising in data protection, online safety and consumer law before
> the closed beta, and again before public launch. Dates marked *(verify)* came from secondary
> sources that disagreed with each other.

## 3.1 Which regimes apply

| Regime | Applies because | Key obligations for UNDO |
| --- | --- | --- |
| **UK GDPR + Data Protection Act 2018**, as amended by the **Data (Use and Access) Act 2025** (most data protection changes in force from 5 February 2026; complaints-procedure duty from 19 June 2026) | UNDO processes personal data of UK users | Lawful basis per purpose; Art. 9 conditions for special category data; DPIA (Art. 35); records of processing (Art. 30); data subject rights incl. access, erasure, portability; processor contracts (Art. 28); international transfer safeguards; a data protection complaints procedure; ICO registration fee |
| **Online Safety Act 2023** (Part 3, user-to-user service) | Users can encounter content from other users (profiles, messages, video, Planner group chats) | Illegal content risk assessment; illegal content safety duties (codes of practice in force since 17 March 2025); children's access assessment; if children can access, children's risk assessment and protection duties; reporting and complaints; terms of service duties; record keeping |
| **PECR** (Privacy and Electronic Communications Regulations), as amended by DUAA | Device storage (SDKs, analytics identifiers), marketing emails/push | Consent for non-essential device storage/access (DUAA added some exemptions, e.g. certain analytics — check scope); consent or soft opt-in for marketing |
| **Consumer protection**: Consumer Rights Act 2015; Consumer Contracts Regulations 2013; **DMCCA 2024** Part 4 (unfair commercial practices, in force 6 April 2025; subscription contracts regime expected in **2027** — reports say January or spring 2027 *(verify)*) | Selling subscriptions and bookings to consumers | Pre-contract information; 14-day cancellation rights for digital services (with the leisure-services exemption for dated bookings); no drip pricing; no hidden paid promotion; no fake reviews; subscription reminders, easy cancellation and cooling-off once the regime starts |
| **CAP Code** (ASA) | Advertising and sponsored placements | Marketing must be obviously identifiable as marketing (rule 2.1); no misleading claims |
| **Platform-to-Business Regulation** (retained EU Reg. 2019/1150 and UK enforcement regulations) | Planner intermediates between venues (business users) and consumers | Clear terms for business users; disclose main ranking parameters and any paid influence on ranking; internal complaint handling for business users |
| **Equality Act 2010** | UNDO provides a service to the public | Must not discriminate in provision of the service; reasonable adjustments (accessibility); risk area: ranking systems that disadvantage protected groups |
| **Payment Services Regulations 2017 / E-Money** | Planner takes money for venues | Avoid holding client funds: use Stripe Connect so Stripe is the regulated payment provider |
| **Gambling Act 2005** | Wheel | Not gambling if spins cannot be bought individually and the "prize" has no money's worth. Keep it that way |
| **App store terms** (Apple, Google) | Distribution | See §3.4; contractual but existential |

**When expanding internationally (Phase 5):** EU GDPR and an EU representative (Art. 27); **Digital
Services Act** (online platform duties, Art. 26 advertising transparency and the ban on ads based on
profiling with special category data, Art. 27 recommender transparency, Art. 28 minors); **EU AI Act**
Art. 50 transparency for chatbots (from 2 August 2026); US: COPPA (we exclude minors), state privacy
laws, **California SB 243** (companion chatbots, in effect since January 2026, private right of
action), **New York AI companion law** (since 5 November 2025), Washington's chatbot law (from
1 January 2027), state "dating safety" laws; Australia: Online Safety Act and eSafety industry codes
and standards (the regime that led to OmeTV's removal from Australian app stores).

## 3.2 Risk register

Likelihood (L) and impact (I) are rated 1–5. "Owner" is the role accountable once the team exists.

| # | Risk | Source of obligation | L | I | Mitigation built into the plan | Owner |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | Minors access the service | OSA (children's access assessment; HEAA), UK GDPR, AADC, app stores | 4 | 5 | HEAA before any social visibility; age re-check on signals (reports of "looks under 18", language cues); minors' accounts closed and data minimised; no "verify later" | Trust & Safety lead |
| R2 | Stranger Chat removed from App Store (Apple 1.2 "Chatroulette-style… random or anonymous chat") or Google Play | App store guidelines | 4 | 5 | Verified, non-anonymous design; launch on web/Android first; written safety case to App Review; feature flag so iOS can ship without it | Product lead |
| R3 | Grooming, cyberflashing, intimate image abuse in live video or messages | OSA priority offences (cyberflashing priority since Jan 2026); Sexual Offences Act s.66A | 4 | 5 | Blur-first video, on-device nudity detection, frame sampling, hash matching (CSAM, intimate image abuse — Ofcom's May 2026 statement on IIA hash matching), human moderation during open hours, rapid ban | T&S lead |
| R4 | CSEA content detected and not reported | OSA s.66 duty to report CSEA content to the NCA (*verify commencement status*); NCMEC reporting if US-based provider or US users later | 2 | 5 | Incident runbook; evidence preservation; designated person; hash list memberships | T&S lead + counsel |
| R5 | Unlawful processing of ethnicity/skin tone or orientation data | UK GDPR Art. 9 | 3 | 5 | Explicit, separate, withdrawable consent; blind-indexed storage; no inference; no ranking/ads use; DPIA | DPO / privacy lead |
| R6 | Discovery band discriminates by protected characteristic | Equality Act 2010; UK GDPR fairness principle (Art. 5(1)(a)); reputational | 3 | 4 | Band inputs exclude sensitive data; quarterly fairness audit; option to drop the band (see 01 §1.2) | Data lead |
| R7 | Users not told how ranking/profiling works | UK GDPR Arts. 13–15, 21, 22 (as amended by DUAA); DMCCA misleading omissions | 3 | 3 | "How discovery works" page; band included in data export; plain-language Premium description | Product lead |
| R8 | Contact upload processes non-users' numbers unlawfully | UK GDPR Art. 6(1)(f), transparency | 3 | 3 | Opt-in; transient matching; no storage of non-matches; LIA | Privacy lead |
| R9 | AI Best Friend harms a vulnerable user (self-harm, dependency) | OSA (where in scope), consumer law, product liability, NY/CA companion laws for those markets | 3 | 5 | Crisis protocol; serious mode; no therapist claims; session reminders; usage caps; red-team testing before launch | Product + T&S |
| R10 | Paid placements not clearly labelled, or organic results suppressed | DMCCA banned practices; CAP rule 2.1; P2B ranking transparency | 2 | 4 | "Sponsored" label component; ranking parameters published; organic results never removed | Commercial lead |
| R11 | Drip pricing on bookings | DMCCA (CMA direct enforcement, fines up to 10% of global turnover) | 2 | 4 | All mandatory fees in the first price shown | Commercial lead |
| R12 | Subscription practices (auto-renew, cancellation) unlawful | DMCCA subscription regime (2027 *(verify)*); CCRs; store rules | 3 | 3 | Design to the DMCCA standard now: reminders, one-step cancellation, cooling-off | Product lead |
| R13 | Personal data breach (messages, photos, sensitive data) | UK GDPR Arts. 32–34 (72-hour ICO notification) | 3 | 5 | Encryption, least privilege, audit, pen tests, breach runbook | Engineering lead |
| R14 | Staff misuse of access to private messages | UK GDPR Art. 32; trust | 2 | 5 | No default staff access to message content; break-glass access tied to a report, time-limited, second-person approval, audited | Engineering lead |
| R15 | Location leaks enable stalking (trilateration) | UK GDPR security; safety | 3 | 5 | Snap location to a grid before distance; round displayed distance; rate-limit discovery | Engineering lead |
| R16 | Romance and investment fraud ("pig-butchering") | OSA fraud duties (fraud offences are priority illegal content); consumer trust | 4 | 4 | Verification badges; scam-pattern detection in messages (links, crypto, off-platform moves); warnings; reporting | T&S lead |
| R17 | Taking money for venues without authorisation | PSRs 2017 | 2 | 4 | Stripe Connect; no UNDO-held client funds | Finance lead |
| R18 | Booking cancellations and refunds mishandled | CRA 2015; CCRs (leisure-services exemption from the 14-day right for dated services) | 3 | 3 | Policy snapshot stored per booking; refund workflow; venue terms | Commercial lead |
| R19 | International transfers without safeguards (US vendors) | UK GDPR Chapter V | 3 | 3 | UK Extension to the EU–US Data Privacy Framework where the vendor is certified, otherwise IDTA/Addendum; transfer risk assessments | Privacy lead |
| R20 | Accessibility failures exclude disabled users | Equality Act reasonable adjustments | 3 | 3 | WCAG 2.2 AA target; screen-reader labels; reduced-motion mode for the Wheel | Design lead |

## 3.3 Documents and assessments needed before launch

| Document | Required by | Phase |
| --- | --- | --- |
| Data Protection Impact Assessment (covers profiling, special category data, location, biometrics in age/selfie checks, AI) | UK GDPR Art. 35 | Before Phase 1 beta |
| Records of processing activities | Art. 30 | Phase 1 |
| Legitimate interests assessments (fraud prevention, safety signals, contact discovery, analytics) | Art. 6(1)(f) | Phase 1–2 |
| Privacy notice (layered, in-app) and consent texts (sensitive data, contacts, marketing, analytics) | Arts. 7, 13 | Phase 1 |
| Terms of service, community guidelines, enforcement policy, appeals process | OSA terms of service duties; consumer law | Phase 1 |
| Illegal content risk assessment and record | OSA | Before any user-to-user feature goes live |
| Children's access assessment and record (concluding "not likely to be accessed" only on the basis of HEAA + access controls) | OSA | Before launch |
| Online safety governance: named accountable person, moderation policies, training | Ofcom codes | Phase 1 |
| Processor agreements with every vendor (age assurance, moderation, cloud, email, SMS, AI, analytics) | Art. 28 | Before data flows |
| Transfer risk assessments | Chapter V | Before data flows |
| Subscription terms, cancellation and refund policy | CCRs, DMCCA | Phase 3 |
| Business user terms (venues), ranking disclosure, advertising policy | P2B, CAP | Phase 4 |
| AI Best Friend safety case: red-team results, crisis protocol, disclosures | Product safety; US state laws for expansion | Phase 3 |
| Incident response runbooks: data breach (72 h), CSEA, imminent risk to life, law enforcement requests | UK GDPR; OSA | Phase 1 |
| ICO data protection fee | DPA 2018 fees regulations | Before processing |

## 3.4 App store obligations

- **Apple 1.2 (user-generated content):** filtering of objectionable material, reporting with timely
  responses, blocking, published contact information. Apps "used primarily for… Chatroulette-style
  experiences, random or anonymous chat, objectification of real people (such as 'hot-or-not'
  voting)" may be removed without notice. Apple strengthened 1.2's moderation requirements on
  16 October 2026, with a focus on non-consensual intimate imagery.
- **Apple 1.1.4:** "hookup" apps that may include pornography are not allowed. UNDO prohibits nudity
  and sexual content in all surfaces.
- **Apple 4.3(b):** new dating apps must offer a meaningfully different experience.
- **Apple 4.8:** offer Sign in with Apple (or an equivalent privacy-focused login) alongside Google.
- **Apple 5.1.1(v):** in-app account deletion.
- **Apple 3.1.1 / 3.1.3(e):** subscriptions via in-app purchase; real-world bookings must *not* use
  in-app purchase.
- **Google Play:** Child Safety Standards policy (for social and dating apps: published standards
  against child sexual abuse and exploitation, in-app reporting, a child-safety point of contact);
  Age-Restricted Content and Functionality policy extended to random-chat apps from 26 August 2026;
  Play Billing for digital subscriptions.

## 3.5 Additional obligations that depend on what UNDO actually does

| If UNDO… | Then also assess |
| --- | --- |
| reaches 3 million UK users and offers direct messaging | OSA Category 2B threshold (additional transparency duties) |
| reaches 7 million UK users with a content recommender system and forwarding/resharing | OSA Category 1 threshold |
| reaches £250m qualifying worldwide revenue | Ofcom fees regime notification |
| stores ID document images (rather than taking a pass/fail result) | Much higher breach impact; avoid by design — vendor keeps documents, UNDO keeps the outcome |
| uses selfie checks to *uniquely identify* a person (e.g. ban evasion by face matching) | Biometric data is special category when used for unique identification: explicit consent, DPIA |
| sells alcohol-inclusive packages or travel + accommodation bundles | Licensing; Package Travel Regulations 2018 |
| resells tickets | Consumer Rights Act 2015 ss.90–95 (secondary ticketing information) |
| lets users pay each other or split bills | Payment services regulation; use a regulated provider's product |
| operates in the EU | DSA, GDPR representative, AI Act, Omnibus price and ranking rules |

## 3.6 Fairness note on the discovery band and ethnicity filters

Building both features together is legal *if designed carefully*, but it creates the platform's main
reputational exposure. Our position:

1. User-chosen filters are a user's private choice in their personal life; the platform's role is to
   honour or not honour them. Counsel should confirm whether offering ethnicity filters engages the
   Equality Act service-provision rules; our working assumption is that the higher legal risk sits
   in **platform-driven ranking**, which is why the band never uses sensitive data and is audited.
2. Filters are never on by default and never suggested.
3. Aggregated fairness audits use only consented data, minimum group sizes of 50, and are reviewed
   by someone outside the team that builds the model.
4. If an audit shows a protected group is systematically disadvantaged by the band, the remedy is a
   model change within one release cycle; the audit and remedy are recorded in the DPIA.

## Sources

- ICO: The Data (Use and Access) Act 2025 — summary of the changes:
  https://ico.org.uk/about-the-ico/what-we-do/legislation-we-cover/data-use-and-access-act-2025/the-data-use-and-access-act-2025-duaa-summary-of-the-changes/
- DLA Piper: UK commencement of the data protection provisions in the DUAA (Feb 2026):
  https://privacymatters.dlapiper.com/2026/02/uk-commencement-of-the-data-protection-provisions-in-the-data-use-and-access-act/
- Ofcom: Statement on age assurance and children's access (16 Jan 2025):
  https://www.ofcom.org.uk/online-safety/protecting-children/statement-age-assurance-and-childrens-access
- Ofcom: Children's access assessment duties:
  https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/childrens-access-assessment-duties-under-the-online-safety-act
- Ofcom: Statement — new priority offences (serious self-harm and cyberflashing):
  https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/statement-new-priority-offences-serious-self-harm-and-cyberflashing
- Ofcom: Statement — detecting intimate image abuse:
  https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/statement-detecting-intimate-image-abuse
- Ofcom: Additional Safety Measures statement:
  https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/online-safety-additional-safety-measures
- Lewis Silkin: subscriptions regime timing (2026):
  https://www.lewissilkin.com/insights/2026/04/02/consumer-law-update-subscriptions-regime-delayed-again-to-spring-2027-102mops
- Brodies: DMCCA subscription contracts — timeline:
  https://brodies.com/insights/commercial-contracts-and-outsourcing/the-dmcca-subscription-contracts-the-timeline-just-got-shorter/
- Apple App Review Guidelines: https://developer.apple.com/app-store/review/guidelines/
- Apple: Strengthening App Review Guidelines against nonconsensual intimate imagery (Oct 2026):
  https://developer.apple.com/news/?id=vvzx6cul
- Google Play: random and anonymous chat apps policy update:
  https://support.google.com/googleplay/android-developer/answer/17036597
- Future of Privacy Forum: California SB 243 and chatbot legislation:
  https://fpf.org/blog/understanding-the-new-wave-of-chatbot-legislation-california-sb-243-and-beyond/
- Orrick: 2026 state chatbot laws: https://www.orrick.com/en/Insights/2026/04/2026-State-Chatbot-Laws-Key-Provisions-and-Regulatory-Trends
